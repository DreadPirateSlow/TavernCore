//=============================================================================
// TavernRespawn.js
//=============================================================================
/*:
 * @target MV MZ
 * @plugindesc v1.1 Intercept Game Over: revive party, send to respawn map, and prevent looping Game Over calls. 
 * @author Rick + LUCY
 *
 * @param RespawnMapId
 * @text Respawn Map ID
 * @type number
 * @min 1
 * @default 1
 * @desc Map ID to send the player to after "death".
 *
 * @param RespawnX
 * @text Respawn X
 * @type number
 * @min 0
 * @default 10
 * @desc X coordinate on the respawn map.
 *
 * @param RespawnY
 * @text Respawn Y
 * @type number
 * @min 0
 * @default 10
 * @desc Y coordinate on the respawn map.
 *
 * @param RespawnHpRate
 * @text HP % on Respawn
 * @type number
 * @decimals 0
 * @min 1
 * @max 100
 * @default 25
 * @desc Party HP after respawn, as a % of max HP. (e.g. 25 = 25% of MHP)
 *
 * @param ClearAllStates
 * @text Clear All States on Respawn
 * @type boolean
 * @default true
 * @desc If true, removes all states from actors when they respawn.
 *
 * @param RespawnSwitchId
 * @text Respawn Switch ID
 * @type switch
 * @default 0
 * @desc Optional. If > 0, this switch will be turned ON when the party respawns (for eventing "you died" sequences).
 *
 * @param RespawnCommonEventId
 * @text Respawn Common Event ID
 * @type common_event
 * @default 0
 * @desc Optional. If > 0, this Common Event is reserved after respawn.
 *
 * @param PostRespawnGameOverCooldown
 * @text Game Over Cooldown (frames)
 * @type number
 * @min 0
 * @max 600
 * @default 60
 * @desc During this many frames after respawn, any Game Over calls are ignored. Helps stop ABS/game loops.
 *
 * @help
 * ============================================================================
 * TavernRespawn.js
 * ============================================================================
 * Instead of the Game Over scene, this plugin:
 *   - Revives the party (HP % configurable)
 *   - Clears states (optional)
 *   - Warps them to a target map and coordinates
 *   - Optionally flips a switch + runs a common event
 *   - Ignores repeated Game Over calls for a short cooldown
 *
 * Lets you EVENT player death (blackouts, penalties, etc.) instead of hard
 * Game Over.
 *
 * --------------------------------------------------------------------------
 * HOW IT BEHAVES
 * --------------------------------------------------------------------------
 * Engine normally does:
 *   SceneManager.goto(Scene_Gameover);
 *
 * This plugin intercepts that and calls our respawn logic instead, unless:
 *   - The plugin is disabled with a plugin command, OR
 *   - We’re inside a temporary cooldown period, in which case it just ignores 
 *     further Game Over calls.
 *
 * Cooldown is mainly to stop ABS or other systems from spamming Game Over
 * while the party just got revived.
 *
 * --------------------------------------------------------------------------
 * EVENTING THE DEATH
 * --------------------------------------------------------------------------
 * 1) Set "Respawn Switch ID" in params, e.g. 20 = [JustRespawned].
 * 2) On respawn map, make an Autorun event:
 *      Condition: [JustRespawned] is ON
 *      - Show text, apply penalties, whatever
 *      - Turn [JustRespawned] OFF at the end
 *      - Turn off its own self switch or ensure the condition will be false
 *
 * Optional:
 *   - "Respawn Common Event ID" runs once after respawn wherever you are.
 *
 * --------------------------------------------------------------------------
 * PLUGIN COMMANDS (MV)
 * --------------------------------------------------------------------------
 *   TavernRespawn Enable
 *     - Enables the respawn system (default).
 *
 *   TavernRespawn Disable
 *     - Disables the respawn system. Game Over scene works normally.
 *
 *   TavernRespawn RespawnNow
 *     - Immediately applies the respawn logic (revive + warp) as if a Game
 *       Over happened.
 *
 * --------------------------------------------------------------------------
 * ORDER
 * --------------------------------------------------------------------------
 * Place this UNDER core/engine scripts, Yanfly, Alpha ABS, and your
 * TavernCore/TavernMed plugins.
 *
 * ============================================================================
 */

var Imported = Imported || {};
Imported.TavernRespawn = true;

var TavernRespawn = TavernRespawn || {};

(function() {
  "use strict";

  var parameters = PluginManager.parameters("TavernRespawn");

  var RespawnMapId          = Number(parameters["RespawnMapId"] || 1);
  var RespawnX              = Number(parameters["RespawnX"] || 10);
  var RespawnY              = Number(parameters["RespawnY"] || 10);
  var RespawnHpRate         = Number(parameters["RespawnHpRate"] || 25);
  var ClearAllStates        = String(parameters["ClearAllStates"] || "true") === "true";
  var RespawnSwitchId       = Number(parameters["RespawnSwitchId"] || 0);
  var RespawnCommonEventId  = Number(parameters["RespawnCommonEventId"] || 0);
  var PostRespawnCooldown   = Number(parameters["PostRespawnGameOverCooldown"] || 60);

  TavernRespawn._enabled    = true;
  TavernRespawn._cooldown   = 0;      // Frames remaining where Game Over is ignored
  TavernRespawn._inProgress = false;  // Guard against re-entry

  // Clamp
  RespawnHpRate       = Math.max(1, Math.min(100, RespawnHpRate));
  PostRespawnCooldown = Math.max(0, Math.min(600, PostRespawnCooldown));

  //--------------------------------------------------------------------------
  // Core respawn routine
  //--------------------------------------------------------------------------

  TavernRespawn.handleGameOver = function() {
    // If disabled, do nothing here; SceneManager.goto will decide what to do
    if (!this._enabled) {
      return;
    }

    // If already respawning, don't try again
    if (this._inProgress) {
      return;
    }

    this._inProgress = true;

    var rate = RespawnHpRate / 100;
    var members = $gameParty.members();

    for (var i = 0; i < members.length; i++) {
      var actor = members[i];
      if (!actor) continue;

      var newHp = Math.floor(actor.mhp * rate);
      if (newHp < 1) newHp = 1;

      // If dead, revive; if alive but low, raise to at least rate
      if (actor.isDead && actor.isDead()) {
        actor.setHp(newHp);
      } else {
        if (actor.hp < newHp) {
          actor.setHp(newHp);
        }
      }

      if (ClearAllStates && actor.clearStates) {
        actor.clearStates();
      }
    }

    // Flip respawn switch if configured
    if (RespawnSwitchId > 0 && $gameSwitches) {
      $gameSwitches.setValue(RespawnSwitchId, true);
    }

    // Reserve common event if configured
    if (RespawnCommonEventId > 0 && $gameTemp) {
      $gameTemp.reserveCommonEvent(RespawnCommonEventId);
    }

    // Transfer player to respawn point if valid
    if (RespawnMapId > 0 && $gamePlayer) {
      var dir = $gamePlayer.direction ? $gamePlayer.direction() : 2;
      $gamePlayer.reserveTransfer(RespawnMapId, RespawnX, RespawnY, dir, 0);
    }

    // Set cooldown so further Game Over calls are ignored for a while
    TavernRespawn._cooldown = PostRespawnCooldown;

    // Back to map instead of Game Over scene
    SceneManager.goto(Scene_Map);

    this._inProgress = false;
  };

  //--------------------------------------------------------------------------
  // Hook SceneManager.goto to catch Game Over
  //--------------------------------------------------------------------------

  var _SceneManager_goto = SceneManager.goto;
  SceneManager.goto = function(sceneClass) {
    if (sceneClass === Scene_Gameover && typeof TavernRespawn !== "undefined") {
      // If disabled, or we don't want to intercept, let original run
      if (!TavernRespawn._enabled) {
        _SceneManager_goto.call(this, sceneClass);
        return;
      }

      // If we are in cooldown, ignore this Game Over entirely
      if (TavernRespawn._cooldown > 0) {
        return;
      }

      // Otherwise, handle respawn instead of real Game Over
      TavernRespawn.handleGameOver();
    } else {
      _SceneManager_goto.call(this, sceneClass);
    }
  };

  //--------------------------------------------------------------------------
  // Cooldown tick on Scene_Map
  //--------------------------------------------------------------------------

  var _TR_Scene_Map_update = Scene_Map.prototype.update;
  Scene_Map.prototype.update = function() {
    _TR_Scene_Map_update.call(this);
    if (TavernRespawn._cooldown > 0) {
      TavernRespawn._cooldown--;
    }
  };

  //--------------------------------------------------------------------------
  // Plugin Commands (MV)
  //--------------------------------------------------------------------------

  var _TR_Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _TR_Game_Interpreter_pluginCommand.call(this, command, args);

    if (command.toLowerCase() === "tavernrespawn") {
      var sub = (args[0] || "").toLowerCase();

      if (sub === "enable") {
        TavernRespawn._enabled = true;

      } else if (sub === "disable") {
        TavernRespawn._enabled = false;

      } else if (sub === "respawnnow") {
        TavernRespawn.handleGameOver();
      }
    }
  };

})();