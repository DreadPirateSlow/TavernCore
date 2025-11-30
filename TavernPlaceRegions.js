//=============================================================================
// TavernPlaceRegions.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.2 Region overrides for TavernPlace events, scoped into Alpha ABS LOS via wrapper. 
 * @author Rick + LUCY
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log internal region override behavior to console.
 *
 * @help
 * ============================================================================
 * TavernPlaceRegions.js
 * ============================================================================
 * REQUIREMENTS
 * ------------
 * - Requires: TavernPlaceEvents.js
 * - Load ORDER:
 *      Alpha ABS
 *      TavernPlaceEvents
 *      TavernPlacePreview (optional)
 *      TavernPlaceRegions   <== this plugin
 *      TavernEventSafety    (optional, can be below this)
 *
 * PURPOSE
 * -------
 * Lets placed TavernPlace events override the Region ID of the tile they sit on
 * **only for Alpha ABS LOS / solid checks**, without touching Game_Map.regionId()
 * globally.
 *
 * That means:
 *   - Alpha ABS LOS & projectile checks treat those tiles as Region N.
 *   - All other regionId-based systems see the original map region.
 *
 * HOW TO USE
 * ----------
 * 1) On the TEMPLATE MAP, edit the template event used by TavernPlace.
 *
 * 2) In the event's Note box, add:
 *
 *      <TavernRegion: N>
 *
 *    Where N is the Region ID that should behave as "solid / wall" for ABS.
 *    Typically N is one of the "Map Solid Regions" in the ABS plugin params.
 *
 * 3) When TavernPlace spawns that template on a map:
 *      - The tile (x,y) is tracked with override: (x,y) -> N
 *      - When ABS checks LOS for that tile, we feed it N.
 *
 * TECHNICAL NOTES
 * ---------------
 * - Overrides are stored in: $gameMap._tavernRegionOverrides = { "x,y": regionId }
 * - They are rebuilt:
 *      - On Game_Map.setup(mapId)
 *      - After TavernPlace.spawnOnCurrentMap(...)
 *
 * - We DO NOT patch Game_Map.regionId globally anymore.
 *   Instead we:
 *      - Wrap BattleManagerABS.isNoSolidRegion(point)
 *      - For tiles with overrides:
 *           -> Temporarily monkeypatch $gameMap.regionId so that:
 *                  regionId(x,y) for THAT tile returns the override
 *                  all other tiles call the original regionId
 *           -> Call the original isNoSolidRegion
 *           -> Restore $gameMap.regionId
 *
 * This keeps ABS AI behavior intact and just "lies" about the tile region
 * during the LOS check, which is what we actually care about.
 *
 * ============================================================================
 */

var Imported = Imported || {};
Imported.TavernPlaceRegions = true;

var TavernPlaceRegions = TavernPlaceRegions || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernPlaceRegions";
  var params = PluginManager.parameters(PLUGIN_NAME);
  var DEBUG_LOGGING = String(params["DebugLogging"] || "false") === "true";

  function dbg() {
    if (!DEBUG_LOGGING) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernPlaceRegions]");
    console.log.apply(console, args);
  }

  if (!window.TavernPlace) {
    console.error("TavernPlaceRegions: TavernPlaceEvents.js is required and must be above this plugin.");
    return;
  }

  //--------------------------------------------------------------------------
  // Build overrides from TavernPlace persistence
  //--------------------------------------------------------------------------

  TavernPlaceRegions.rebuildOverridesForMap = function(mapId) {
    if (!$gameSystem || !$gameMap) return;
    if ($gameMap.mapId() !== mapId) return;

    $gameMap._tavernRegionOverrides = {};

    var dataStore = $gameSystem._tavernPlaceData;
    if (!dataStore) return;

    var store = dataStore[mapId];
    if (!store || !store.length) {
      dbg("No TavernPlace records for map", mapId, "-> no region overrides.");
      return;
    }

    dbg("Rebuilding region overrides for map:", mapId, "records:", store.length);

    for (var i = 0; i < store.length; i++) {
      var rec = store[i];
      if (!rec) continue;

      var template = TavernPlace.getTemplate
        ? TavernPlace.getTemplate(rec.titleId)
        : null;
      if (!template) {
        dbg("Skip region override: no template for titleId", rec.titleId);
        continue;
      }

      var dataEvent = TavernPlace.getTemplateEventData
        ? TavernPlace.getTemplateEventData(template)
        : null;
      if (!dataEvent) {
        dbg("Skip region override: no dataEvent for titleId", rec.titleId);
        continue;
      }

      var note = String(dataEvent.note || "");
      var match = note.match(/<TavernRegion\s*:\s*(\d+)\s*>/i);
      if (!match) continue;

      var regionId = Number(match[1] || 0);
      if (!regionId || regionId < 0) continue;

      var key = rec.x + "," + rec.y;
      $gameMap._tavernRegionOverrides[key] = regionId;
      dbg("Override tile", key, "-> region", regionId, "(titleId", rec.titleId + ")");
    }
  };

  //--------------------------------------------------------------------------
  // Hook Game_Map.setup to clear & rebuild overrides for the map
  //--------------------------------------------------------------------------

  var _TPR_Game_Map_setup = Game_Map.prototype.setup;
  Game_Map.prototype.setup = function(mapId) {
    _TPR_Game_Map_setup.call(this, mapId);
    this._tavernRegionOverrides = {};
    if (window.TavernPlaceRegions && typeof TavernPlaceRegions.rebuildOverridesForMap === "function") {
      TavernPlaceRegions.rebuildOverridesForMap(mapId);
    }
  };

  //--------------------------------------------------------------------------
  // Hook TavernPlace.spawnOnCurrentMap to refresh overrides after new placement
  //--------------------------------------------------------------------------

  var _TPR_spawnOnCurrentMap = TavernPlace.spawnOnCurrentMap;
  TavernPlace.spawnOnCurrentMap = function(titleId, x, y) {
    _TPR_spawnOnCurrentMap.call(TavernPlace, titleId, x, y);
    if ($gameMap && typeof TavernPlaceRegions.rebuildOverridesForMap === "function") {
      TavernPlaceRegions.rebuildOverridesForMap($gameMap.mapId());
    }
  };

  //--------------------------------------------------------------------------
  // Alpha ABS LOS hook: wrapped BattleManagerABS.isNoSolidRegion
  //--------------------------------------------------------------------------

  if (window.BattleManagerABS && window.AlphaABS && AlphaABS.Parameters) {
    dbg("Wrapping BattleManagerABS.isNoSolidRegion for TavernPlace region overrides.");

    var _TPR_ABS_isNoSolidRegion = BattleManagerABS.isNoSolidRegion;

    BattleManagerABS.isNoSolidRegion = function(point) {
      if (!$gameMap || !$dataMap) {
        return _TPR_ABS_isNoSolidRegion.call(this, point);
      }

      var x = point.x;
      var y = point.y;

      // Check if there's an override for this specific tile
      var overrideRid = null;
      if ($gameMap._tavernRegionOverrides) {
        var key = x + "," + y;
        if ($gameMap._tavernRegionOverrides.hasOwnProperty(key)) {
          overrideRid = $gameMap._tavernRegionOverrides[key];
        }
      }

      // No override -> just use original ABS logic
      if (overrideRid === null || overrideRid === undefined) {
        return _TPR_ABS_isNoSolidRegion.call(this, point);
      }

      // There IS an override:
      // Temporarily monkeypatch $gameMap.regionId so that regionId(x,y)
      // returns overrideRid, everything else behaves normally.
      var origRegionId = $gameMap.regionId;
      $gameMap.regionId = function(x2, y2) {
        if (x2 === x && y2 === y) {
          return overrideRid;
        }
        return origRegionId.call(this, x2, y2);
      };

      var result;
      try {
        result = _TPR_ABS_isNoSolidRegion.call(this, point);
      } finally {
        // Restore original regionId regardless of ABS behavior
        $gameMap.regionId = origRegionId;
      }

      return result;
    };

  } else {
    dbg("BattleManagerABS or AlphaABS.Parameters not found. TavernPlaceRegions LOS hook inactive.");
  }

})();