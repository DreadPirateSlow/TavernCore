//=============================================================================
// TavernABS_Spawner.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.0 Helper commands to spawn Alpha ABS enemies cleanly (coords or regions). 
 * @author Rick + LUCY
 *
 * @param DebugLogging
 * @type boolean
 * @default false
 * @desc Log spawn operations to console.
 *
 * @help
 * ============================================================================
 * TavernABS_Spawner
 * ============================================================================
 * PURPOSE
 * -------
 * Give you simple ABS enemy spawns *without* fighting the engine:
 * - Uses $gameMap.spawnABSBot(eventId, x, y)
 * - Lets you spawn by region or explicit tile
 *
 * REQUIREMENTS
 * ------------
 * - Alpha ABS (Alpha_ABS_build.js)
 *
 * LOAD ORDER
 * ----------
 *   Alpha ABS
 *   TavernABS_Spawner   <== this plugin
 *
 * ============================================================================
 * PLUGIN COMMANDS
 * ============================================================================
 *
 * 1) TABS_SpawnAt eventId x y
 *    - Spawns an ABS enemy using SpawnMapAI eventId at map coords (x, y).
 *
 *    Example:
 *      TABS_SpawnAt 3 10 12
 *    -> Spawns SpawnMapAI event #3 at (10, 12).
 *
 * --------------------------------------------------------------------------
 *
 * 2) TABS_SpawnRegion eventId regionId count
 *    - Picks random tiles with that region ID and spawns ABS enemies there.
 *    - Uses $gameMap.getRandomSpawnPointOnRegionABS(regionId) so it respects
 *      passability, player position, spawn-block zones, etc.
 *
 *    Example:
 *      TABS_SpawnRegion 3 5 4
 *    -> Spawns 4 copies of SpawnMapAI event #3 on region 5.
 *
 * ============================================================================
 * NOTES
 * ============================================================================
 * - "eventId" is the event on the ABS Spawn Map (set in ABS plugin params),
 *   NOT a normal map event and NOT TavernPlace templates.
 *
 * - This plugin does NOT handle saving / persisting spawned enemies manually;
 *   it just calls ABS’s own spawn API.
 *
 * ============================================================================
 */

var Imported = Imported || {};
Imported.TavernABS_Spawner = true;

var TavernABS_Spawner = TavernABS_Spawner || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernABS_Spawner";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var DEBUG_LOGGING =
    String(params["DebugLogging"] || "false") === "true";

  function dbg() {
    if (!DEBUG_LOGGING) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernABS_Spawner]");
    console.log.apply(console, args);
  }

  function canUseABS() {
    if (!$gameMap || !$gameMap.spawnABSBot) {
      console.error(PLUGIN_NAME + ": Alpha ABS not detected (no spawnABSBot).");
      return false;
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Core helpers
  // -------------------------------------------------------------------------

  TavernABS_Spawner.spawnAt = function(spawnEventId, x, y) {
    if (!canUseABS()) return;
    spawnEventId = Number(spawnEventId || 0);
    x = Number(x || 0);
    y = Number(y || 0);
    if (!spawnEventId) {
      dbg("spawnAt: invalid spawnEventId:", spawnEventId);
      return;
    }
    dbg("spawnAt:", "spawnEventId=", spawnEventId, "x=", x, "y=", y);
    $gameMap.spawnABSBot(spawnEventId, x, y);
  };

  TavernABS_Spawner.spawnOnRegion = function(spawnEventId, regionId, count) {
    if (!canUseABS()) return;
    spawnEventId = Number(spawnEventId || 0);
    regionId = Number(regionId || 0);
    count = Number(count || 1);

    if (!spawnEventId || !regionId) {
      dbg("spawnOnRegion: invalid args:", spawnEventId, regionId, count);
      return;
    }
    if (count < 1) count = 1;

    dbg("spawnOnRegion:", "spawnEventId=", spawnEventId, "regionId=", regionId, "count=", count);

    // Use ABS's own region helper if present
    if (typeof $gameMap.getRandomSpawnPointOnRegionABS === "function") {
      for (var i = 0; i < count; i++) {
        var pt = $gameMap.getRandomSpawnPointOnRegionABS(regionId);
        if (pt) {
          dbg(" -> spawning at", pt.x, pt.y);
          $gameMap.spawnABSBot(spawnEventId, pt.x, pt.y);
        } else {
          dbg(" -> no valid point found for region", regionId);
          break;
        }
      }
    } else {
      // Fallback: naive scan
      var positions = [];
      var w = $gameMap.width();
      var h = $gameMap.height();
      for (var x = 0; x < w; x++) {
        for (var y = 0; y < h; y++) {
          if ($gameMap.regionId(x, y) === regionId) {
            positions.push({x:x, y:y});
          }
        }
      }
      if (!positions.length) {
        dbg("spawnOnRegion fallback: no tiles with region", regionId);
        return;
      }
      // shuffle
      for (var i2 = positions.length - 1; i2 > 0; i2--) {
        var j = Math.floor(Math.random() * (i2 + 1));
        var tmp = positions[i2];
        positions[i2] = positions[j];
        positions[j] = tmp;
      }
      var used = positions.slice(0, count);
      used.forEach(function(pt) {
        dbg(" -> spawning at", pt.x, pt.y);
        $gameMap.spawnABSBot(spawnEventId, pt.x, pt.y);
      });
    }
  };

  // -------------------------------------------------------------------------
  // Plugin commands
  // -------------------------------------------------------------------------

  var _TABS_Game_Interpreter_pluginCommand =
    Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _TABS_Game_Interpreter_pluginCommand.call(this, command, args);

    if (!command) return;
    command = command.toUpperCase();

    switch (command) {
      case "TABS_SPAWNAT":
        // TABS_SpawnAt eventId x y
        TavernABS_Spawner.spawnAt(args[0], args[1], args[2]);
        break;

      case "TABS_SPAWNREGION":
        // TABS_SpawnRegion eventId regionId count
        TavernABS_Spawner.spawnOnRegion(args[0], args[1], args[2]);
        break;
    }
  };

})();