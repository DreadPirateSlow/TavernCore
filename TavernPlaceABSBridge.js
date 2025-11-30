//=============================================================================
// TavernPlaceABSBridge.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.1 Makes TavernPlaceEvents-spawned enemies become real Alpha ABS bots. Includes manual ABS template overrides. 
 * @author Rick + LUCY
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log bridge operations to console.
 *
 * @param ForceABSForTitles
 * @text Force ABS for Title IDs
 * @type string
 * @default 
 * @desc Comma-separated list of TavernPlace TitleIds that should ALWAYS be treated as ABS enemy templates.
 *
 * @help
 * ============================================================================
 * TavernPlaceABSBridge
 * v1.1
 * ============================================================================
 * PURPOSE
 * -------
 * Let TavernPlaceEvents handle WHERE enemies spawn (click / region / dynamic /
 * persistent), and let Alpha ABS handle HOW they behave (AI, damage, aggro).
 *
 * HOW IT WORKS
 * ------------
 * - You define a TavernPlace template that points to an event which already
 *   has an Alpha ABS enemy tag:
 *
 *      <ABS: 5>        // Enemy ID 5 (from database)
 *
 * - When TavernPlace.spawnOnCurrentMap(...) creates the event on the map,
 *   this bridge:
 *      1) Detects that the template is an ABS enemy template
 *           - via <ABS: n> OR
 *           - via ForceABSForTitles list
 *      2) Calls $gameMap.addABSEvent(eventId), which replaces that
 *         Game_Event with a Game_AIBot (Alpha ABS enemy).
 *
 * - When TavernPlace.rebuildForMap(mapId) runs (after map setup / refresh /
 *   watchdog), this bridge re-applies addABSEvent for all ABS templates so
 *   your enemies stay proper ABS bots after reloads.
 *
 * REQUIREMENTS
 * ------------
 * - Alpha ABS (Alpha_ABS_build.js)
 * - TavernPlaceEvents.js
 *
 * LOAD ORDER
 * ----------
 *   Alpha ABS
 *   TavernPlaceEvents
 *   TavernPlaceABSBridge   <== this plugin
 *
 * USAGE
 * -----
 * 1) On some map (could be a dedicated "enemy template" map), create an
 *    event for your enemy with:
 *
 *      - Note: <ABS: N>    (N = enemy ID from database)
 *
 * 2) In TavernPlaceEvents plugin params, add a template pointing at that
 *    event:
 *
 *      - TitleId:       e.g. 10
 *      - MapId:         that template map
 *      - EventId:       that event’s ID
 *
 * 3) (Optional but recommended) Add "10" to ForceABSForTitles in THIS plugin
 *    if you want to guarantee ABS behavior even if metadata detection fails.
 *
 * 4) Spawn it with TavernPlace:
 *
 *      TavernPlace Spawn 10
 *      TavernPlace SpawnRegion 10 5 3
 *      TavernPlace StartClick 10 6
 *
 * Those placed events with TitleId 10 will now be turned into Alpha ABS
 * enemies via $gameMap.addABSEvent(eventId).
 *
 * NOTES
 * -----
 * - Non-enemy TavernPlace templates are untouched (no ABS tag + not forced
 *   => no ABS).
 * - This plugin does NOT touch Alpha ABS’s own spawn system; it just uses
 *   $gameMap.addABSEvent(id).
 * ============================================================================
 */

var Imported = Imported || {};
Imported.TavernPlaceABSBridge = true;

var TavernPlaceABSBridge = TavernPlaceABSBridge || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernPlaceABSBridge";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var DEBUG_LOGGING =
    String(params["DebugLogging"] || "false") === "true";

  var forcedListRaw = String(params["ForceABSForTitles"] || "");
  var forcedABSSet = {};
  if (forcedListRaw.trim()) {
    forcedListRaw.split(",").forEach(function(s) {
      var n = Number(s.trim());
      if (n) forcedABSSet[n] = true;
    });
  }

  function dbg() {
    if (!DEBUG_LOGGING) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernPlaceABSBridge]");
    console.log.apply(console, args);
  }

  if (!window.TavernPlace) {
    console.error(PLUGIN_NAME + ": TavernPlaceEvents.js is required and must be above this plugin.");
    return;
  }

  if (!Game_Map.prototype.addABSEvent) {
    console.error(PLUGIN_NAME + ": Alpha ABS (addABSEvent) not found. Load Alpha ABS before this plugin.");
    return;
  }

  //-------------------------------------------------------------------------
  // Helper: detect ABS template by TitleId
  //-------------------------------------------------------------------------

  TavernPlaceABSBridge._absTemplateCache = {};

  TavernPlaceABSBridge.isABSTemplate = function(titleId) {
    titleId = Number(titleId || 0);
    if (!titleId) return false;

    // Manual overrides always win
    if (forcedABSSet[titleId]) {
      this._absTemplateCache[titleId] = true;
      dbg("TitleId", titleId, "forced as ABS template via param.");
      return true;
    }

    if (this._absTemplateCache.hasOwnProperty(titleId)) {
      return this._absTemplateCache[titleId];
    }

    var isABS = false;

    try {
      if (!TavernPlace.getTemplate || !TavernPlace.getTemplateEventData) {
        this._absTemplateCache[titleId] = false;
        return false;
      }

      var template = TavernPlace.getTemplate(titleId);
      if (!template) {
        this._absTemplateCache[titleId] = false;
        return false;
      }

      var dataEvent = TavernPlace.getTemplateEventData(template);
      if (!dataEvent) {
        this._absTemplateCache[titleId] = false;
        return false;
      }

      // Make sure meta exists; some loaders never called extractMetadata.
      if (!dataEvent.meta) {
        if (window.DataManager && typeof DataManager.extractMetadata === "function") {
          DataManager.extractMetadata(dataEvent);
        }
      }

      var meta = dataEvent.meta || {};
      var v = meta.ABS || meta.abs;
      if (v != null && Number(v) > 0) {
        isABS = true;
      }

    } catch (e) {
      console.error(PLUGIN_NAME + ": error checking ABS template for titleId " + titleId, e);
      isABS = false;
    }

    this._absTemplateCache[titleId] = isABS;
    if (isABS) {
      dbg("TitleId", titleId, "marked as ABS template via <ABS:> note.");
    }
    return isABS;
  };

  //-------------------------------------------------------------------------
  // Helper: get TavernPlace store for current map
  //-------------------------------------------------------------------------

  function getMapStore(mapId) {
    if (!$gameSystem) return null;
    var data = $gameSystem._tavernPlaceData;
    if (!data) return null;
    return data[mapId] || null;
  }

  //-------------------------------------------------------------------------
  // Hook: TavernPlace.spawnOnCurrentMap -> auto-convert ABS templates
  //-------------------------------------------------------------------------

  var _TPE_spawnOnCurrentMap = TavernPlace.spawnOnCurrentMap;
  TavernPlace.spawnOnCurrentMap = function(titleId, x, y) {
    var mapId = $gameMap ? $gameMap.mapId() : 0;
    var beforeLen = 0;
    var storeBefore = getMapStore(mapId);
    if (storeBefore) beforeLen = storeBefore.length;

    _TPE_spawnOnCurrentMap.call(this, titleId, x, y);

    var store = getMapStore(mapId);
    if (!store || store.length === 0) return;

    if (store.length <= beforeLen) return;

    var rec = store[store.length - 1];
    if (!rec) return;

    if (rec.mapId !== mapId) {
      dbg("Spawn bridge: record map mismatch; expected", mapId, "got", rec.mapId);
      return;
    }

    if (Number(rec.titleId) !== Number(titleId)) {
      for (var i = store.length - 1; i >= beforeLen; i--) {
        if (store[i] && Number(store[i].titleId) === Number(titleId)) {
          rec = store[i];
          break;
        }
      }
    }

    var eventId = rec.eventId;
    if (!eventId || !$gameMap._events[eventId]) {
      dbg("Spawn bridge: no live event for record eventId", eventId);
      return;
    }

    if (!TavernPlaceABSBridge.isABSTemplate(titleId)) {
      return;
    }

    if (typeof Game_AIBot !== "undefined" &&
        $gameMap._events[eventId] instanceof Game_AIBot) {
      dbg("Spawn bridge: event", eventId, "already Game_AIBot.");
      return;
    }

    try {
      dbg("Spawn bridge: converting event", eventId, "on map", mapId, "to Game_AIBot.");
      $gameMap.addABSEvent(eventId);
    } catch (e) {
      console.error(PLUGIN_NAME + ": failed to convert event " + eventId + " to ABS enemy.", e);
    }
  };

  //-------------------------------------------------------------------------
  // Hook: TavernPlace.rebuildForMap -> re-apply ABS conversion after rebuild
  //-------------------------------------------------------------------------

  var _TPE_rebuildForMap = TavernPlace.rebuildForMap;
  TavernPlace.rebuildForMap = function(mapId) {
    _TPE_rebuildForMap.call(this, mapId);

    if (!$gameMap || $gameMap.mapId() !== mapId) return;
    if (!$gameSystem) return;

    var store = getMapStore(mapId);
    if (!store || store.length === 0) return;

    dbg("Rebuild bridge: checking ABS conversions for map", mapId, "records:", store.length);

    for (var i = 0; i < store.length; i++) {
      var rec = store[i];
      if (!rec) continue;

      var titleId = rec.titleId;
      if (!TavernPlaceABSBridge.isABSTemplate(titleId)) continue;

      var eventId = rec.eventId;
      if (!eventId) continue;

      var ev = $gameMap._events[eventId];
      if (!ev) continue;

      if (typeof Game_AIBot !== "undefined" &&
          ev instanceof Game_AIBot) {
        continue;
      }

      try {
        dbg("Rebuild bridge: converting rebuilt event", eventId, "to Game_AIBot.");
        $gameMap.addABSEvent(eventId);
      } catch (e) {
        console.error(PLUGIN_NAME + ": failed to convert rebuilt event " + eventId + " to ABS enemy.", e);
      }
    }
  };

})();