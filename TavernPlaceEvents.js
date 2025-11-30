//=============================================================================
// TavernPlaceEvents.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.3 Dynamic, persistent event placement with region-based spawning & click placement (save-safe + watchdog). 
 * @author Rick + LUCY
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log internal operations to the console.
 *
 * @param Templates
 * @text Event Templates
 * @type struct<TavernPlaceTemplate>[]
 * @default []
 * @desc Defines which event on which map is used as a spawnable template.
 *
 * @param EnableClickPlacement
 * @text Enable Click Placement
 * @type boolean
 * @default true
 * @desc If true, allows starting a click-to-place mode via plugin command.
 *
 * @param DefaultClickRange
 * @text Default Click Range
 * @type number
 * @min 0
 * @default 0
 * @desc Max range from player (in tiles) for click placement. 0 = unlimited.
 *
 * @help
 * ============================================================================
 * TavernPlaceEvents.js
 * ============================================================================
 * PURPOSE
 * -------
 * - Unlimited dynamic event placement (chests, walls, props, etc.)
 * - Events persist across map changes and save/load
 * - Self switches work (stable eventId per placed event)
 * - Region-based spawning by Region ID
 * - Click-to-place mode with optional range from player
 *
 * THIS VERSION ADDS:
 * - A watchdog that runs after Game_Map.update:
 *      - If any placed event that SHOULD exist is missing/broken on the current
 *        map, it automatically calls rebuildForMap(mapId).
 *      - Fixes the "placed events disappear right after save until map reload"
 *        issue caused by other plugins wiping map events.
 *
 * --------------------------------------------------------------------------
 * TEMPLATE DEFINITIONS
 * --------------------------------------------------------------------------
 * "Templates" param defines which event is used as a spawn template:
 *
 *  - TitleId:   Your own numeric ID used in plugin commands
 *  - MapId:     Map that contains the original/template event
 *  - EventId:   Event ID on that map to clone
 *
 * --------------------------------------------------------------------------
 * PLUGIN COMMANDS
 * --------------------------------------------------------------------------
 * Prefix:  TavernPlace
 *
 * 1) Spawn specific coordinates:
 *
 *   TavernPlace Spawn <TitleId> [x] [y]
 *
 *     <TitleId> : template ID from params
 *     [x], [y]  : optional, use player pos if omitted
 *
 * 2) Spawn on Region ID:
 *
 *   TavernPlace SpawnRegion <TitleId> <RegionId> [count]
 *
 * 3) Click placement mode:
 *
 *   TavernPlace StartClick <TitleId> [Range]
 *   TavernPlace CancelClick
 *
 * Range uses Chebyshev distance (max(dx,dy)).
 *
 * --------------------------------------------------------------------------
 * PERSISTENCE
 * --------------------------------------------------------------------------
 * - All placed events live in:
 *     $gameSystem._tavernPlaceData[mapId] = [ { titleId, x, y, eventId, ... } ]
 *
 * - On:
 *     - Game_Map.setup(mapId)
 *     - Game_Map.refresh()
 *     - Watchdog after Game_Map.update()
 *   ? TavernPlace.rebuildForMap(mapId) restores any missing/broken events.
 *
 * ============================================================================
 */

 /*~struct~TavernPlaceTemplate:
  * @param TitleId
  * @text Title ID
  * @type number
  * @min 1
  * @default 1
  * @desc Numeric ID used in plugin commands to refer to this template.
  *
  * @param MapId
  * @text Template Map ID
  * @type number
  * @min 1
  * @default 1
  * @desc Map ID where the original/template event lives.
  *
  * @param EventId
  * @text Template Event ID
  * @type number
  * @min 1
  * @default 1
  * @desc Event ID on that map to use as the template.
  */

var Imported = Imported || {};
Imported.TavernPlaceEvents = true;

var TavernPlace = TavernPlace || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernPlaceEvents";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var DEBUG_LOGGING       = String(params["DebugLogging"] || "false") === "true";
  var ENABLE_CLICK        = String(params["EnableClickPlacement"] || "true") === "true";
  var DEFAULT_CLICK_RANGE = Number(params["DefaultClickRange"] || 0) || 0;

  function dbg() {
    if (!DEBUG_LOGGING) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernPlace]");
    console.log.apply(console, args);
  }

  // -------------------------------------------------------------------------
  // Parse Templates
  // -------------------------------------------------------------------------
  function parseStructArray(param) {
    if (!param) return [];
    var raw;
    try {
      raw = JSON.parse(param);
    } catch (e) {
      return [];
    }
    if (!Array.isArray(raw)) return [];
    return raw.map(function(e) {
      if (!e) return null;
      try {
        return JSON.parse(e);
      } catch (e2) {
        return null;
      }
    }).filter(function(e) { return !!e; });
  }

  var TEMPLATE_LIST = parseStructArray(params["Templates"]);

  TavernPlace._templatesById = {};

  TEMPLATE_LIST.forEach(function(t) {
    if (!t) return;
    var titleId = Number(t.TitleId || 0);
    var mapId   = Number(t.MapId || 0);
    var evId    = Number(t.EventId || 0);
    if (!titleId || !mapId || !evId) return;

    TavernPlace._templatesById[titleId] = {
      titleId: titleId,
      mapId: mapId,
      eventId: evId
    };

    // Preload template map data
    var varName = "$TavernTemplateMap" + mapId;
    if (!window[varName]) {
      var filename = "Map" + String(mapId).padZero(3) + ".json";
      DataManager.loadDataFile(varName, filename);
      dbg("Requesting template map load:", filename, "->", varName);
    }
  });

  // -------------------------------------------------------------------------
  // Template helpers
  // -------------------------------------------------------------------------
  TavernPlace.getTemplate = function(titleId) {
    return this._templatesById[titleId] || null;
  };

  TavernPlace.getTemplateEventData = function(template) {
    if (!template) return null;
    var mapId = template.mapId;
    var eventId = template.eventId;
    var varName = "$TavernTemplateMap" + mapId;
    var dataMap = window[varName];

    if (!dataMap || !dataMap.events) {
      dbg("Template map not loaded or invalid:", mapId, "var:", varName);
      return null;
    }
    var base = dataMap.events[eventId];
    if (!base) {
      dbg("Template event not found: map", mapId, "event", eventId);
      return null;
    }

    return JSON.parse(JSON.stringify(base));
  };

  // -------------------------------------------------------------------------
  // Persistence store
  // -------------------------------------------------------------------------
  function ensureSystemStore() {
    if (!$gameSystem) return;
    if (!$gameSystem._tavernPlaceData) {
      $gameSystem._tavernPlaceData = {}; // mapId -> array
    }
  }

  function getMapStore(mapId) {
    ensureSystemStore();
    if (!$gameSystem._tavernPlaceData[mapId]) {
      $gameSystem._tavernPlaceData[mapId] = [];
    }
    return $gameSystem._tavernPlaceData[mapId];
  }

  // -------------------------------------------------------------------------
  // Sprite refresh
  // -------------------------------------------------------------------------
  TavernPlace._needsSpriteRefresh = false;

  TavernPlace.requestSpriteRefresh = function() {
    this._needsSpriteRefresh = true;
  };

  // -------------------------------------------------------------------------
  // Spawn core
  // -------------------------------------------------------------------------
  TavernPlace.spawnOnCurrentMap = function(titleId, x, y) {
    if (!$gameMap || !$dataMap) return;
    var template = this.getTemplate(titleId);
    if (!template) {
      dbg("No template found for TitleId:", titleId);
      return;
    }

    var dataEvent = this.getTemplateEventData(template);
    if (!dataEvent) {
      dbg("Template event data missing for TitleId:", titleId);
      return;
    }

    var mapId = $gameMap.mapId();

    if (typeof x !== "number") x = $gamePlayer.x;
    if (typeof y !== "number") y = $gamePlayer.y;

    var store = getMapStore(mapId);
    var baseMax = ($dataMap.events ? $dataMap.events.length - 1 : 0);
    var dynMax = store.reduce(function(max, r) {
      return Math.max(max, r.eventId || 0);
    }, 0);
    var nextId = Math.max(baseMax, dynMax) + 1;

    if (!$dataMap.events) {
      $dataMap.events = [null];
    }
    if (nextId >= $dataMap.events.length) {
      $dataMap.events[nextId] = null;
    }

    dataEvent.id = nextId;
    dataEvent.x = x;
    dataEvent.y = y;

    $dataMap.events[nextId] = dataEvent;

    var ev = new Game_Event(mapId, nextId);
    $gameMap._events[nextId] = ev;

    var record = {
      titleId: titleId,
      mapId: mapId,
      x: x,
      y: y,
      eventId: nextId,
      templateMapId: template.mapId,
      templateEventId: template.eventId
    };
    store.push(record);

    dbg("Spawned TavernPlace event:", record);

    this.requestSpriteRefresh();
  };

  // -------------------------------------------------------------------------
  // Rebuild for map (idempotent-ish)
  // -------------------------------------------------------------------------
  TavernPlace.rebuildForMap = function(mapId) {
    if (!$dataMap || !$gameMap) return;
    ensureSystemStore();
    var store = $gameSystem._tavernPlaceData[mapId];
    if (!store || !store.length) return;

    if (!$dataMap.events) $dataMap.events = [null];

    dbg("Rebuilding placed events for map:", mapId, "count:", store.length);

    var baseMax = $dataMap.events.length - 1;
    var dynMax = store.reduce(function(max, r) {
      return Math.max(max, r.eventId || 0);
    }, 0);

    store.forEach(function(rec) {
      var template = TavernPlace.getTemplate(rec.titleId);
      if (!template) {
        dbg("Rebuild skip: no template for titleId", rec.titleId);
        return;
      }

      var eventId = rec.eventId || 0;
      if (!eventId) {
        eventId = Math.max(baseMax, dynMax) + 1;
        rec.eventId = eventId;
        dynMax = eventId;
      }

      var currentData = $dataMap.events[eventId];
      var needData = false;

      if (!currentData || !currentData.pages || !currentData.pages.length) {
        needData = true;
      }

      if (needData) {
        var dataEvent = TavernPlace.getTemplateEventData(template);
        if (!dataEvent) {
          dbg("Rebuild skip: no data for template titleId", rec.titleId);
          return;
        }

        if (eventId >= $dataMap.events.length) {
          $dataMap.events[eventId] = null;
        }

        dataEvent.id = eventId;
        dataEvent.x  = rec.x;
        dataEvent.y  = rec.y;
        $dataMap.events[eventId] = dataEvent;
      }

      if (!$gameMap._events[eventId]) {
        var ev = new Game_Event(mapId, eventId);
        $gameMap._events[eventId] = ev;
      }
    });

    this.requestSpriteRefresh();
  };

  // -------------------------------------------------------------------------
  // Watchdog: verify map state after update
  // -------------------------------------------------------------------------
  TavernPlace.verifyMapState = function(mapId) {
    if (!$gameSystem || !$gameMap || !$dataMap) return;
    if (!$gameSystem._tavernPlaceData) return;

    var store = $gameSystem._tavernPlaceData[mapId];
    if (!store || !store.length) return;

    var needsRebuild = false;

    for (var i = 0; i < store.length; i++) {
      var rec = store[i];
      if (!rec || !rec.eventId) { needsRebuild = true; break; }

      var ev = $gameMap._events[rec.eventId];
      var dataEv = $dataMap.events ? $dataMap.events[rec.eventId] : null;

      if (!ev || !dataEv || !dataEv.pages || !dataEv.pages.length) {
        needsRebuild = true;
        break;
      }
    }

    if (needsRebuild) {
      dbg("Watchdog: detected missing/broken placed events on map", mapId, "? rebuilding.");
      this.rebuildForMap(mapId);
    }
  };

  // -------------------------------------------------------------------------
  // Spawn on Region
  // -------------------------------------------------------------------------
  TavernPlace.spawnOnRegion = function(titleId, regionId, count) {
    if (!$gameMap) return;
    regionId = Number(regionId || 0);
    if (!regionId) {
      dbg("SpawnOnRegion: invalid regionId:", regionId);
      return;
    }
    count = Number(count || 1);
    if (count < 1) count = 1;

    var allPositions = [];
    var w = $gameMap.width();
    var h = $gameMap.height();

    for (var x = 0; x < w; x++) {
      for (var y = 0; y < h; y++) {
        if ($gameMap.regionId(x, y) === regionId) {
          allPositions.push({ x: x, y: y });
        }
      }
    }

    if (!allPositions.length) {
      dbg("SpawnOnRegion: no tiles found with region:", regionId);
      return;
    }

    for (let i = allPositions.length - 1; i > 0; i--) {
      let j = Math.floor(Math.random() * (i + 1));
      var tmp = allPositions[i];
      allPositions[i] = allPositions[j];
      allPositions[j] = tmp;
    }

    var used = allPositions.slice(0, count);
    var self = this;
    used.forEach(function(pos) {
      self.spawnOnCurrentMap(titleId, pos.x, pos.y);
    });
  };

  // -------------------------------------------------------------------------
  // Game_Map.setup hook
  // -------------------------------------------------------------------------
  var _TavernPlace_Game_Map_setup = Game_Map.prototype.setup;
  Game_Map.prototype.setup = function(mapId) {
    _TavernPlace_Game_Map_setup.call(this, mapId);
    TavernPlace.rebuildForMap(mapId);
  };

  // -------------------------------------------------------------------------
  // Game_Map.refresh hook
  // -------------------------------------------------------------------------
  var _TavernPlace_Game_Map_refresh = Game_Map.prototype.refresh;
  Game_Map.prototype.refresh = function() {
    _TavernPlace_Game_Map_refresh.call(this);
    if (window.TavernPlace && typeof TavernPlace.rebuildForMap === "function") {
      TavernPlace.rebuildForMap(this.mapId());
    }
  };

  // -------------------------------------------------------------------------
  // Game_Map.update hook (watchdog)
  // -------------------------------------------------------------------------
  var _TavernPlace_Game_Map_update = Game_Map.prototype.update;
  Game_Map.prototype.update = function(sceneActive) {
    _TavernPlace_Game_Map_update.call(this, sceneActive);
    if (window.TavernPlace && typeof TavernPlace.verifyMapState === "function") {
      TavernPlace.verifyMapState(this.mapId());
    }
  };

  // -------------------------------------------------------------------------
  // Spriteset_Map: add sprites for new events
  // -------------------------------------------------------------------------
  var _TavernPlace_Spriteset_Map_update = Spriteset_Map.prototype.update;
  Spriteset_Map.prototype.update = function() {
    _TavernPlace_Spriteset_Map_update.call(this);
    this.updateTavernPlaceSprites();
  };

  Spriteset_Map.prototype.updateTavernPlaceSprites = function() {
    if (!TavernPlace._needsSpriteRefresh) return;
    TavernPlace._needsSpriteRefresh = false;

    if (!this._characterSprites) return;

    var currentChars = this._characterSprites.map(function(s) {
      return s._character;
    });

    var events = $gameMap.events();
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (!ev) continue;
      if (currentChars.indexOf(ev) === -1) {
        var sprite = new Sprite_Character(ev);
        this._characterSprites.push(sprite);
        this._tilemap.addChild(sprite);
      }
    }
  };

  // -------------------------------------------------------------------------
  // Click placement mode
  // -------------------------------------------------------------------------
  TavernPlace._clickMode = {
    active: false,
    titleId: 0,
    range: 0
  };

  TavernPlace.isClickPlacementActive = function() {
    return !!(this._clickMode && this._clickMode.active);
  };

  TavernPlace.startClickPlacement = function(titleId, range) {
    if (!ENABLE_CLICK) {
      dbg("Click placement disabled via parameters.");
      return;
    }
    titleId = Number(titleId || 0);
    if (!titleId || !this.getTemplate(titleId)) {
      dbg("StartClick: invalid or unknown TitleId:", titleId);
      return;
    }
    range = (typeof range === "number") ? range : DEFAULT_CLICK_RANGE;

    this._clickMode.active  = true;
    this._clickMode.titleId = titleId;
    this._clickMode.range   = range || 0;

    dbg("Click placement started. TitleId:", titleId, "Range:", range);
  };

  TavernPlace.cancelClickPlacement = function() {
    this._clickMode.active  = false;
    this._clickMode.titleId = 0;
    this._clickMode.range   = 0;
    dbg("Click placement cancelled.");
  };

  TavernPlace.updateClickPlacement = function() {
    if (!this.isClickPlacementActive()) return;
    if (!ENABLE_CLICK) return;
    if (!$gameMap || !$gamePlayer) return;

    if (TouchInput.isTriggered()) {
      var sx = TouchInput.x;
      var sy = TouchInput.y;

      var mx = $gameMap.canvasToMapX(sx);
      var my = $gameMap.canvasToMapY(sy);
      var x = Math.floor(mx);
      var y = Math.floor(my);

      x = x.clamp(0, $gameMap.width() - 1);
      y = y.clamp(0, $gameMap.height() - 1);

      var px = $gamePlayer.x;
      var py = $gamePlayer.y;

      var range = this._clickMode.range || DEFAULT_CLICK_RANGE;
      var inRange = true;
      if (range > 0) {
        var dx = Math.abs(x - px);
        var dy = Math.abs(y - py);
        inRange = (Math.max(dx, dy) <= range);
      }

      if (!inRange) {
        dbg("Click placement: tile out of range. x,y:", x, y, "player:", px, py, "range:", range);
        return;
      }

      this.spawnOnCurrentMap(this._clickMode.titleId, x, y);
    }
  };

  // -------------------------------------------------------------------------
  // Scene_Map hooks: block click-to-move during placement
  // -------------------------------------------------------------------------
  var _TavernPlace_Scene_Map_processMapTouch = Scene_Map.prototype.processMapTouch;
  Scene_Map.prototype.processMapTouch = function() {
    if (TavernPlace.isClickPlacementActive && TavernPlace.isClickPlacementActive()) {
      return;
    }
    _TavernPlace_Scene_Map_processMapTouch.call(this);
  };

  var _TavernPlace_Scene_Map_update = Scene_Map.prototype.update;
  Scene_Map.prototype.update = function() {
    _TavernPlace_Scene_Map_update.call(this);
    if (TavernPlace.updateClickPlacement) {
      TavernPlace.updateClickPlacement();
    }
  };

  // -------------------------------------------------------------------------
  // Plugin Commands
  // -------------------------------------------------------------------------
  var _TavernPlace_Game_Interpreter_pluginCommand =
    Game_Interpreter.prototype.pluginCommand;

  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _TavernPlace_Game_Interpreter_pluginCommand.call(this, command, args);

    if (!command) return;
    var cmd = command.toLowerCase();
    if (cmd !== "tavernplace") return;

    var sub = (args[0] || "").toLowerCase();

    if (sub === "spawn") {
      var titleId = Number(args[1] || 0);
      var x = args.length > 2 ? Number(args[2]) : undefined;
      var y = args.length > 3 ? Number(args[3]) : undefined;
      TavernPlace.spawnOnCurrentMap(titleId, x, y);

    } else if (sub === "spawnregion") {
      var titleId2 = Number(args[1] || 0);
      var regionId = Number(args[2] || 0);
      var count = args.length > 3 ? Number(args[3]) : 1;
      TavernPlace.spawnOnRegion(titleId2, regionId, count);

    } else if (sub === "startclick") {
      var tId = Number(args[1] || 0);
      var r   = args.length > 2 ? Number(args[2]) : undefined;
      TavernPlace.startClickPlacement(tId, r);

    } else if (sub === "cancelclick") {
      TavernPlace.cancelClickPlacement();
    }
  };

})();