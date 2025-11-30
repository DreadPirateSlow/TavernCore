//=============================================================================
// TavernSafeZones.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.2 Safe-zone switch & merged home regions with visible boundary based on TavernPlace "home" tiles. 
 * @author Rick + LUCY
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log safe-zone behavior to console.
 *
 * @param SafeZoneSwitch
 * @text Safe Zone Switch ID
 * @type switch
 * @default 0
 * @desc Game switch that will be ON when the player stands anywhere in the merged home region, OFF otherwise.
 *
 * @param SafeZoneRadius
 * @text Safe Zone Radius
 * @type number
 * @min 0
 * @default 2
 * @desc Chebyshev radius around each TavernHome tile that counts as "home area". 0 = only the cornerstone tile.
 *
 * @param HighlightEnabled
 * @text Enable Boundary Highlight
 * @type boolean
 * @default true
 * @desc If true, draws an outline around the merged home region on the map.
 *
 * @param HighlightColor
 * @text Highlight Color
 * @type string
 * @default #00FFAA
 * @desc Hex color for home boundary outline. Example: #FF0000
 *
 * @param HighlightAlpha
 * @text Highlight Alpha
 * @type number
 * @decimals 2
 * @min 0
 * @max 1
 * @default 0.8
 * @desc Transparency of the boundary outline (0 to 1).
 *
 * @param HighlightThickness
 * @text Highlight Thickness
 * @type number
 * @min 1
 * @default 2
 * @desc Line thickness (pixels) for the boundary outline.
 *
 * @help
 * ============================================================================
 * TavernSafeZones.js
 * ============================================================================
 * PURPOSE
 * -------
 * - Mark certain TavernPlace templates as "home cornerstones".
 * - Build a merged safe region around those tiles (square radius).
 * - Turn a switch ON while the player stands anywhere inside that region.
 * - Draw an outline around the *outer border* of the merged home area.
 *
 * This does NOT touch Alpha ABS internals.
 * You use the switch yourself in ABS logic to make enemies ignore the player "at home".
 *
 * --------------------------------------------------------------------------
 * HOW TO MARK HOME CORNERSTONES
 * --------------------------------------------------------------------------
 * 1) On the TEMPLATE MAP, open the template event used by TavernPlace.
 * 2) In the event's NOTE box, add:
 *
 *      <TavernHome>
 *
 * 3) That template, when spawned via TavernPlace, becomes a cornerstone tile.
 *
 * --------------------------------------------------------------------------
 * SAFE REGION AROUND CORNERSTONES
 * --------------------------------------------------------------------------
 * - Plugin param SafeZoneRadius (R):
 *      For each cornerstone at (hx, hy), all tiles (x, y) with
 *
 *          max(|x - hx|, |y - hy|) <= R
 *
 *      are considered "home area".
 *
 * - All these tiles are merged:
 *      $gameMap._tavernHomeTiles   : exact cornerstone tiles
 *      $gameMap._tavernSafeTiles   : union of all tiles in radius
 *      $gameMap._tavernSafeBoundary: tiles in safe area that have at least
 *                                    one 4-direction neighbor that is NOT
 *                                    in the safe area.
 *
 * --------------------------------------------------------------------------
 * SAFE SWITCH
 * --------------------------------------------------------------------------
 * - Plugin param SafeZoneSwitch = S
 *
 * - Every frame:
 *      - Player (x,y) is checked against _tavernSafeTiles.
 *      - If inside:
 *          -> $gameSwitches[S] = true
 *        else:
 *          -> $gameSwitches[S] = false
 *
 * - You then use that switch in Alpha ABS:
 *      - "If S is ON, skip aggro / search / attack"
 *
 * --------------------------------------------------------------------------
 * BOUNDARY HIGHLIGHT
 * --------------------------------------------------------------------------
 * - If HighlightEnabled = true:
 *      - A PIXI.Graphics overlay draws outline rectangles for every tile
 *        in _tavernSafeBoundary.
 *      - Color, alpha, thickness are plugin params.
 *      - Overlapping home regions share a merged outer boundary.
 *      - The overlay is redrawn every frame in screen space using
 *        $gameMap.adjustX/Y, so it stays aligned to the map when moving.
 *
 * --------------------------------------------------------------------------
 * INTEGRATION
 * --------------------------------------------------------------------------
 * - Requires: TavernPlaceEvents.js
 * - Load ORDER:
 *      Alpha ABS
 *      TavernPlaceEvents
 *      TavernPlacePreview (optional)
 *      TavernSafeZones   <== this plugin
 *      TavernEventSafety (optional)
 *
 * ============================================================================
 */

var Imported = Imported || {};
Imported.TavernSafeZones = true;

var TavernSafeZones = TavernSafeZones || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernSafeZones";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var DEBUG_LOGGING    = String(params["DebugLogging"] || "false") === "true";
  var SAFE_SWITCH_ID   = Number(params["SafeZoneSwitch"] || 0) || 0;
  var SAFE_RADIUS      = Number(params["SafeZoneRadius"] || 0) || 0;

  var HL_ENABLED       = String(params["HighlightEnabled"] || "true") === "true";
  var HL_COLOR_STR     = String(params["HighlightColor"] || "#00FFAA");
  var HL_ALPHA         = Number(params["HighlightAlpha"] || 0.8) || 0.8;
  var HL_THICKNESS     = Number(params["HighlightThickness"] || 2) || 2;

  // convert hex string to integer
  var HL_COLOR_INT = 0x00FFAA;
  (function() {
    var c = HL_COLOR_STR.trim();
    if (c[0] === "#") c = c.slice(1);
    var parsed = parseInt(c, 16);
    if (!isNaN(parsed)) HL_COLOR_INT = parsed;
  })();

  function dbg() {
    if (!DEBUG_LOGGING) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernSafeZones]");
    console.log.apply(console, args);
  }

  if (!window.TavernPlace) {
    console.error("TavernSafeZones: TavernPlaceEvents.js is required and must be above this plugin.");
    return;
  }

  function keyXY(x, y) {
    return x + "," + y;
  }

  //--------------------------------------------------------------------------
  // Rebuild home tiles & safe region from TavernPlace data
  //--------------------------------------------------------------------------

  TavernSafeZones.rebuildHomeTilesForMap = function(mapId) {
    if (!$gameSystem || !$gameMap) return;
    if ($gameMap.mapId() !== mapId) return;

    $gameMap._tavernHomeTiles      = {};
    $gameMap._tavernSafeTiles      = {};
    $gameMap._tavernSafeBoundary   = {};

    var dataStore = $gameSystem._tavernPlaceData;
    if (!dataStore) return;

    var store = dataStore[mapId];
    if (!store || !store.length) {
      dbg("No TavernPlace records for map", mapId, "-> no home tiles/safe regions.");
      return;
    }

    dbg("Rebuilding home/safe tiles for map:", mapId, "records:", store.length);

    var w = $gameMap.width();
    var h = $gameMap.height();

    // 1) Find cornerstone tiles (TavernHome)
    for (var i = 0; i < store.length; i++) {
      var rec = store[i];
      if (!rec) continue;

      var template = TavernPlace.getTemplate
        ? TavernPlace.getTemplate(rec.titleId)
        : null;
      if (!template) {
        dbg("Skip home tile: no template for titleId", rec.titleId);
        continue;
      }

      var dataEvent = TavernPlace.getTemplateEventData
        ? TavernPlace.getTemplateEventData(template)
        : null;
      if (!dataEvent) {
        dbg("Skip home tile: no dataEvent for titleId", rec.titleId);
        continue;
      }

      var note = String(dataEvent.note || "");
      var hasHome = /<TavernHome\s*>/i.test(note);
      if (!hasHome) continue;

      var key = keyXY(rec.x, rec.y);
      $gameMap._tavernHomeTiles[key] = true;
      dbg("Cornerstone at", key, "(titleId", rec.titleId + ")");
    }

    // 2) Build merged safe region using radius
    var radius = Math.max(0, SAFE_RADIUS);
    var safeTiles = $gameMap._tavernSafeTiles;

    for (var k in $gameMap._tavernHomeTiles) {
      if (!$gameMap._tavernHomeTiles.hasOwnProperty(k)) continue;
      var parts = k.split(",");
      var hx = Number(parts[0]);
      var hy = Number(parts[1]);

      for (var dx = -radius; dx <= radius; dx++) {
        for (var dy = -radius; dy <= radius; dy++) {
          var x = hx + dx;
          var y = hy + dy;
          if (x < 0 || y < 0 || x >= w || y >= h) continue;

          if (Math.max(Math.abs(dx), Math.abs(dy)) <= radius) {
            safeTiles[keyXY(x, y)] = true;
          }
        }
      }
    }

    // 3) Compute boundary of merged safe region
    var boundary = $gameMap._tavernSafeBoundary;
    for (var sk in safeTiles) {
      if (!safeTiles.hasOwnProperty(sk)) continue;
      var sp = sk.split(",");
      var sx = Number(sp[0]);
      var sy = Number(sp[1]);

      var neighbors = [
        keyXY(sx + 1, sy),
        keyXY(sx - 1, sy),
        keyXY(sx, sy + 1),
        keyXY(sx, sy - 1)
      ];

      var isBoundary = false;
      for (var n = 0; n < neighbors.length; n++) {
        var nk = neighbors[n];
        if (!safeTiles[nk]) {
          isBoundary = true;
          break;
        }
      }

      if (isBoundary) {
        boundary[sk] = true;
      }
    }

    dbg("Safe tiles:", Object.keys(safeTiles).length,
        "Boundary tiles:", Object.keys(boundary).length);
  };

  //--------------------------------------------------------------------------
  // Hook Game_Map.setup to clear & rebuild home/safe tiles
  //--------------------------------------------------------------------------

  var _TSZ_Game_Map_setup = Game_Map.prototype.setup;
  Game_Map.prototype.setup = function(mapId) {
    _TSZ_Game_Map_setup.call(this, mapId);
    this._tavernHomeTiles    = {};
    this._tavernSafeTiles    = {};
    this._tavernSafeBoundary = {};
    if (window.TavernSafeZones && typeof TavernSafeZones.rebuildHomeTilesForMap === "function") {
      TavernSafeZones.rebuildHomeTilesForMap(mapId);
    }
  };

  //--------------------------------------------------------------------------
  // Hook TavernPlace.spawnOnCurrentMap to refresh after new placement
  //--------------------------------------------------------------------------

  var _TSZ_spawnOnCurrentMap = TavernPlace.spawnOnCurrentMap;
  TavernPlace.spawnOnCurrentMap = function(titleId, x, y) {
    _TSZ_spawnOnCurrentMap.call(TavernPlace, titleId, x, y);
    if ($gameMap && typeof TavernSafeZones.rebuildHomeTilesForMap === "function") {
      TavernSafeZones.rebuildHomeTilesForMap($gameMap.mapId());
    }
  };

  //--------------------------------------------------------------------------
  // Game_Map.update: evaluate player position vs safe tiles, set switch
  //--------------------------------------------------------------------------

  var _TSZ_Game_Map_update = Game_Map.prototype.update;
  Game_Map.prototype.update = function(sceneActive) {
    _TSZ_Game_Map_update.call(this, sceneActive);
    if (window.TavernSafeZones && typeof TavernSafeZones.updateSafeSwitch === "function") {
      TavernSafeZones.updateSafeSwitch();
    }
  };

  TavernSafeZones.updateSafeSwitch = function() {
    if (!SAFE_SWITCH_ID || !$gamePlayer || !$gameMap) return;

    var x = $gamePlayer.x;
    var y = $gamePlayer.y;
    var key = keyXY(x, y);

    var isHome = false;
    if ($gameMap._tavernSafeTiles && $gameMap._tavernSafeTiles[key]) {
      isHome = true;
    }

    var current = $gameSwitches.value(SAFE_SWITCH_ID);
    if (current !== isHome) {
      $gameSwitches.setValue(SAFE_SWITCH_ID, isHome);
      dbg("SafeZoneSwitch", SAFE_SWITCH_ID, "set to", isHome, "at", key);
    }
  };

  //--------------------------------------------------------------------------
  // Spriteset_Map: overlay for boundary highlight
  //--------------------------------------------------------------------------

  var _TSZ_Spriteset_Map_createLowerLayer = Spriteset_Map.prototype.createLowerLayer;
  Spriteset_Map.prototype.createLowerLayer = function() {
    _TSZ_Spriteset_Map_createLowerLayer.call(this);
    this.createTavernSafeZoneOverlay();
  };

  Spriteset_Map.prototype.createTavernSafeZoneOverlay = function() {
    this._tavernSafeZoneOverlay = new PIXI.Graphics();
    // Attach to baseSprite so we use screen-space coords with adjustX/Y
    this._baseSprite.addChild(this._tavernSafeZoneOverlay);
  };

  var _TSZ_Spriteset_Map_update = Spriteset_Map.prototype.update;
  Spriteset_Map.prototype.update = function() {
    _TSZ_Spriteset_Map_update.call(this);
    this.updateTavernSafeZoneOverlay();
  };

  Spriteset_Map.prototype.updateTavernSafeZoneOverlay = function() {
    if (!this._tavernSafeZoneOverlay) return;

    this._tavernSafeZoneOverlay.clear();
    if (!HL_ENABLED) return;

    var boundary = $gameMap._tavernSafeBoundary;
    if (!boundary) return;

    var tileW = $gameMap.tileWidth();
    var tileH = $gameMap.tileHeight();

    this._tavernSafeZoneOverlay.lineStyle(HL_THICKNESS, HL_COLOR_INT, HL_ALPHA);

    for (var key in boundary) {
      if (!boundary.hasOwnProperty(key)) continue;
      var parts = key.split(",");
      var x = Number(parts[0]);
      var y = Number(parts[1]);

      // Screen-space coords relative to current scroll
      var sx = $gameMap.adjustX(x) * tileW;
      var sy = $gameMap.adjustY(y) * tileH;

      this._tavernSafeZoneOverlay.drawRect(sx, sy, tileW, tileH);
    }
  };

})();