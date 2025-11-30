//=============================================================================
// TavernSafeZonesABS.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.0 Alpha ABS bridge for TavernSafeZones: blind enemies in safe zones and make tagged enemies retreat. 
 * @author Rick + LUCY
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log bridge behavior to console.
 *
 * @param BlindEnemiesInSafeZone
 * @text Blind Enemies in Safe Zone
 * @type boolean
 * @default true
 * @desc If true, Alpha ABS LOS checks cannot see the player while the player stands in a safe zone.
 *
 * @param EnableRetreat
 * @text Enable Retreat Behavior
 * @type boolean
 * @default true
 * @desc If true, events tagged <TavernRetreat> will move away from the player while standing in a safe zone.
 *
 * @help
 * ============================================================================
 * TavernSafeZonesABS.js
 * ============================================================================
 * REQUIREMENTS
 * ------------
 * - Alpha ABS
 * - TavernPlaceEvents.js
 * - TavernSafeZones.js
 *
 * LOAD ORDER (Plugin Manager)
 * ---------------------------
 *   Alpha ABS
 *   TavernPlaceEvents
 *   TavernSafeZones
 *   TavernSafeZonesABS   <== this plugin
 *   TavernEventSafety    (optional)
 *
 * WHAT THIS DOES
 * --------------
 * 1) "Blind" ABS enemies to the player while the player stands in a
 *    TavernSafeZones safe area:
 *
 *    - Wraps BattleManagerABS.checkLineOfSight(point1, point2)
 *    - If player is in safe zone AND point2 is the player's tile,
 *      returns false immediately (no LOS).
 *    - Otherwise, calls the original function.
 *
 * 2) Make enemies "retreat" while they stand inside the safe region:
 *
 *    - Any map event whose NOTE contains <TavernRetreat>
 *      will automatically call moveAwayFromPlayer() each frame
 *      WHILE the player is inside any safe tile.
 *
 * HOW TO USE
 * ----------
 * 1) Make sure TavernSafeZones is working:
 *      - <TavernHome> on your house cornerstone template
 *      - SafeZoneRadius is set
 *      - Safe zone boundary draws correctly
 *      - SafeZoneSwitch flips ON when the player is inside
 *
 * 2) To blind enemies to the player:
 *      - Keep "Blind Enemies in Safe Zone" = true
 *      - No extra setup needed. Enemies simply fail LOS checks
 *        when the player is inside the safe region.
 *
 * 3) To make enemies retreat:
 *      - On the map where an ABS enemy lives, open its event.
 *      - In the EVENT'S NOTE BOX, add:
 *
 *           <TavernRetreat>
 *
 *      - With "Enable Retreat Behavior" = true, whenever that enemy
 *        stands on a safe tile and the player is inside the safe region,
 *        it will step away from the player using moveAwayFromPlayer().
 *
 * NOTES
 * -----
 * - This plugin does NOT change Alpha ABS death logic, damage, etc.
 * - It only:
 *      - short-circuits LOS when aiming at the player in safe zones
 *      - nudges tagged enemy events away from the player inside safe tiles
 *
 * ============================================================================
 */

var Imported = Imported || {};
Imported.TavernSafeZonesABS = true;

var TavernSafeZonesABS = TavernSafeZonesABS || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernSafeZonesABS";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var DEBUG_LOGGING  = String(params["DebugLogging"] || "false") === "true";
  var BLIND_ENEMIES  = String(params["BlindEnemiesInSafeZone"] || "true") === "true";
  var ENABLE_RETREAT = String(params["EnableRetreat"] || "true") === "true";

  function dbg() {
    if (!DEBUG_LOGGING) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernSafeZonesABS]");
    console.log.apply(console, args);
  }

  if (!window.TavernSafeZones) {
    console.error("TavernSafeZonesABS: Requires TavernSafeZones.js above this plugin.");
  }

  function keyXY(x, y) {
    return x + "," + y;
  }

  TavernSafeZonesABS.isPlayerInSafeZone = function() {
    if (!$gameMap || !$gamePlayer) return false;
    var tiles = $gameMap._tavernSafeTiles;
    if (!tiles) return false;
    var key = keyXY($gamePlayer.x, $gamePlayer.y);
    return !!tiles[key];
  };

  //==========================================================================
  // 1) Blind Alpha ABS LOS when player is in safe zone
  //==========================================================================

  if (BLIND_ENEMIES && window.BattleManagerABS) {
    dbg("Enabling LOS blind for player in safe zone.");

    var _TSZABS_ABS_checkLOS = BattleManagerABS.checkLineOfSight;

    BattleManagerABS.checkLineOfSight = function(point1, point2) {
      try {
        if ($gameMap && $gamePlayer && $gameMap._tavernSafeTiles) {
          // Is the player in a safe tile?
          if (TavernSafeZonesABS.isPlayerInSafeZone()) {
            if (point2 && point2.x === $gamePlayer.x && point2.y === $gamePlayer.y) {
              // Someone is trying to check LOS *to the player* while
              // they're in a safe zone. Deny LOS.
              // This prevents enemies from "seeing" the player there.
              return false;
            }
          }
        }
      } catch (e) {
        console.error(e);
      }
      return _TSZABS_ABS_checkLOS.call(this, point1, point2);
    };
  } else {
    dbg("BlindEnemiesInSafeZone disabled or BattleManagerABS missing. LOS hook inactive.");
  }

  //==========================================================================
  // 2) Retreat behavior for tagged enemies in safe tiles
  //==========================================================================

  function eventHasRetreatTag(ev) {
    if (!ev || !ev.eventId || !$dataMap || !$dataMap.events) return false;
    var dataEv = $dataMap.events[ev.eventId()];
    if (!dataEv) return false;
    var note = String(dataEv.note || "");
    return /<TavernRetreat\s*>/i.test(note);
  }

  TavernSafeZonesABS.updateEnemyRetreat = function() {
    if (!ENABLE_RETREAT) return;
    if (!$gameMap || !$gamePlayer) return;

    var tiles = $gameMap._tavernSafeTiles;
    if (!tiles) return;

    // Only bother if player is inside safe area
    if (!TavernSafeZonesABS.isPlayerInSafeZone()) return;

    var events = $gameMap.events();
    if (!events || !events.length) return;

    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (!ev) continue;

      if (!eventHasRetreatTag(ev)) continue;

      var key = keyXY(ev.x, ev.y);
      if (!tiles[key]) continue; // enemy not inside safe area

      // Nudge this enemy away from player
      ev.moveAwayFromPlayer();
    }
  };

  var _TSZABS_Game_Map_update = Game_Map.prototype.update;
  Game_Map.prototype.update = function(sceneActive) {
    _TSZABS_Game_Map_update.call(this, sceneActive);
    if (window.TavernSafeZonesABS && typeof TavernSafeZonesABS.updateEnemyRetreat === "function") {
      TavernSafeZonesABS.updateEnemyRetreat();
    }
  };

})();