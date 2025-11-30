//=============================================================================
// TavernABS_MedallionBridge.js
//=============================================================================
/*:
 * @target MV MZ
 * @plugindesc v1.0 Bridge between TavernMedallion and Alpha ABS: exposes Tavern Rank & Active Title to ABS and TavernCore. 
 * @author Rick + LUCY
 *
 * @param EnableBridge
 * @text Enable Bridge
 * @type boolean
 * @default true
 * @desc Master on/off for this Medallion ? ABS bridge.
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log Medallion / ABS bridge activity to console.
 *
 * @param PlayerActorId
 * @text Player Actor ID
 * @type number
 * @min 1
 * @default 1
 * @desc Actor ID treated as the player for Medallion / title data. Usually 1 in your setup.
 *
 * @param AutoUpdateVariablesOnABS
 * @text Auto-Update Variables on ABS Maps
 * @type boolean
 * @default true
 * @desc If true, Rank & Active Title are written to the configured variables every frame on ABS maps.
 *
 * @param Var_RankName
 * @text Var: Tavern Rank Name
 * @type variable
 * @default 0
 * @desc Game Variable to store current Tavern Rank (string via \V[n]). 0 = disabled.
 *
 * @param Var_ActiveTitleName
 * @text Var: Active Title Name
 * @type variable
 * @default 0
 * @desc Game Variable to store current Active Title name (string via \V[n]). 0 = disabled.
 *
 * @help
 * ============================================================================
 * TavernABS_MedallionBridge.js
 * ============================================================================
 * PURPOSE
 * -------
 * This plugin connects your TavernMedallion system to Alpha ABS *cleanly* by:
 *
 *   - Providing a single place to query:
 *       - Current Tavern Rank (string)
 *       - Current Active Title name (string)
 *
 *   - Exposing this data via:
 *       - Global object:  TavernMedABS
 *       - TavernCore module: "medabs"
 *       - Auto-updated variables for use in events / HUD
 *
 * It does NOT:
 *   - Draw any HUD elements (that will be TavernHud.js)
 *   - Directly modify ABS damage, speed, etc (that can be added later)
 *
 * --------------------------------------------------------------------------
 * HOW IT FINDS RANK & TITLE
 * --------------------------------------------------------------------------
 * Rank:
 *   1) If window.TavernMedallion && TavernMedallion.getRank():
 *        use TavernMedallion.getRank()
 *   2) Else, if $gameSystem._tavernRank exists:
 *        use that
 *   3) Else, if $gameSystem._tavernMedallionRank exists:
 *        use that
 *   4) Else:
 *        empty string
 *
 * Active Title name (for PlayerActorId):
 *   1) If TavernMedallion.getActiveTitleName(actorId):
 *        use that
 *   2) Else, if actor._tavernActiveTitleName exists:
 *        use that
 *   3) Else:
 *        empty string
 *
 * Result: it should "just work" with your existing Medallion plugin, as long
 * as one of those fields/methods exists.
 *
 * --------------------------------------------------------------------------
 * AUTO-VARIABLE UPDATES (OPTIONAL)
 * --------------------------------------------------------------------------
 * If AutoUpdateVariablesOnABS = true, then on every Scene_Map.update **while
 * in ABS context**, this plugin:
 *
 *   - Writes the current Tavern Rank string to Var_RankName (if > 0)
 *   - Writes the current Active Title name to Var_ActiveTitleName (if > 0)
 *
 * This lets you:
 *   - Show rank/title in messages:  "Rank: \V[10]"
 *   - Use them in conditional branches, HUD events, etc.
 *
 * --------------------------------------------------------------------------
 * TAVERNCORE MODULE: "medabs"
 * --------------------------------------------------------------------------
 * If TavernCore is present and has registerModule(), this plugin registers:
 *
 *   TavernCore.exec("medabs", "getRank", this, [])
 *     -> returns current Tavern Rank string.
 *
 *   TavernCore.exec("medabs", "getActiveTitleName", this, [actorId])
 *     -> returns Active Title name for given actorId (defaults to PlayerActorId if omitted).
 *
 *   TavernCore.exec("medabs", "pushVars", this, [varRank, varTitle, actorId])
 *     -> immediately writes rank/title into specified variables once.
 *
 * This is what your future TavernHud.js and ABS behavior plugins will use.
 *
 * --------------------------------------------------------------------------
 * PLUGIN COMMANDS (MV)
 * --------------------------------------------------------------------------
 *   TavernMedABS Log
 *     - Logs current rank and active title for PlayerActorId to the console.
 *
 *   TavernMedABS PushVars varRank varTitle
 *     - Immediately writes:
 *         \V[varRank]  = current Tavern Rank
 *         \V[varTitle] = current Active Title name (PlayerActorId)
 *
 *   TavernMedABS AutoUpdate On
 *   TavernMedABS AutoUpdate Off
 *     - Enables or disables auto-variable updates on ABS maps.
 *
 * Command names are case-insensitive.
 *
 * --------------------------------------------------------------------------
 * REQUIREMENTS & ORDER
 * --------------------------------------------------------------------------
 * Recommended order:
 *   1) Alpha ABS
 *   2) TavernCore
 *   3) TavernMedallion / TavernMedallionPlus
 *   4) TavernLoot / TavernRespawn / etc
 *   5) TavernABSCoreBridge (optional)
 *   6) TavernABS_MedallionBridge   <-- THIS PLUGIN
 *
 * If TavernCore is missing, the bridge still works, but the "medabs" module
 * won't be registered. The global TavernMedABS object will still be available.
 *
 * ============================================================================
 */

var Imported = Imported || {};
Imported.TavernABS_MedallionBridge = true;

var TavernMedABS = window.TavernMedABS || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernABS_MedallionBridge";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var ENABLE_BRIDGE = String(params["EnableBridge"] || "true") === "true";
  var DEBUG_LOGGING = String(params["DebugLogging"] || "false") === "true";

  var PLAYER_ACTOR_ID = Number(params["PlayerActorId"] || 1);

  var AUTO_UPDATE_ON_ABS = String(params["AutoUpdateVariablesOnABS"] || "true") === "true";
  var VAR_RANK_NAME      = Number(params["Var_RankName"] || 0);
  var VAR_TITLE_NAME     = Number(params["Var_ActiveTitleName"] || 0);

  if (!ENABLE_BRIDGE) {
    console.log("TavernABS_MedallionBridge: Bridge disabled via parameters.");
    return;
  }

  function dbg() {
    if (!DEBUG_LOGGING) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernMedABS]");
    console.log.apply(console, args);
  }

  function isABSActive() {
    try {
      if (window.AlphaABS && typeof AlphaABS.isABS === "function") {
        return !!AlphaABS.isABS();
      }
    } catch (e) {
      console.error(e);
    }
    try {
      if ($gameMap && typeof $gameMap.isABS === "function") {
        return !!$gameMap.isABS();
      }
    } catch (e2) {
      console.error(e2);
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Core resolution helpers
  // ---------------------------------------------------------------------------

  TavernMedABS._getRank = function() {
    try {
      // Preferred: Medallion API
      if (window.TavernMedallion && typeof TavernMedallion.getRank === "function") {
        var r = TavernMedallion.getRank();
        if (r != null) return String(r);
      }

      // Fallback: gameSystem fields
      if (window.$gameSystem) {
        if ($gameSystem._tavernRank != null) {
          return String($gameSystem._tavernRank);
        }
        if ($gameSystem._tavernMedallionRank != null) {
          return String($gameSystem._tavernMedallionRank);
        }
      }
    } catch (e) {
      console.error(e);
    }
    return "";
  };

  TavernMedABS._getActiveTitleName = function(actorId) {
    actorId = actorId || PLAYER_ACTOR_ID;
    var actor = (window.$gameActors && $gameActors.actor) ? $gameActors.actor(actorId) : null;
    if (!actor) return "";

    try {
      // Preferred: Medallion API
      if (window.TavernMedallion && typeof TavernMedallion.getActiveTitleName === "function") {
        var t = TavernMedallion.getActiveTitleName(actorId);
        if (t != null) return String(t);
      }

      // Fallback: actor field
      if (actor._tavernActiveTitleName != null) {
        return String(actor._tavernActiveTitleName);
      }
    } catch (e) {
      console.error(e);
    }

    return "";
  };

  TavernMedABS.getRank = function() {
    return this._getRank();
  };

  TavernMedABS.getActiveTitleName = function(actorId) {
    return this._getActiveTitleName(actorId);
  };

  TavernMedABS.setAutoUpdate = function(flag) {
    AUTO_UPDATE_ON_ABS = !!flag;
    dbg("AutoUpdateVariablesOnABS =", AUTO_UPDATE_ON_ABS);
  };

  TavernMedABS._setVar = function(id, value) {
    if (!id || id <= 0) return;
    if (!window.$gameVariables) return;
    try {
      $gameVariables.setValue(id, value);
    } catch (e) {
      console.error(e);
    }
  };

  TavernMedABS.updateVariablesOnABS = function() {
    if (!AUTO_UPDATE_ON_ABS) return;
    if (!window.$gameMap || !window.$gameParty) return;
    if (!isABSActive()) return;

    var rank  = this._getRank();
    var title = this._getActiveTitleName(PLAYER_ACTOR_ID);

    this._setVar(VAR_RANK_NAME,  rank);
    this._setVar(VAR_TITLE_NAME, title);
  };

  TavernMedABS.logStatus = function() {
    dbg("Status:", {
      rank: this._getRank(),
      activeTitle: this._getActiveTitleName(PLAYER_ACTOR_ID),
      playerActorId: PLAYER_ACTOR_ID
    });
  };

  // ---------------------------------------------------------------------------
  // Hook into Scene_Map.update to auto-update variables on ABS maps
  // ---------------------------------------------------------------------------
  var _TMABS_Scene_Map_update = Scene_Map.prototype.update;
  Scene_Map.prototype.update = function() {
    _TMABS_Scene_Map_update.call(this);
    if (!ENABLE_BRIDGE) return;
    if (typeof TavernMedABS.updateVariablesOnABS === "function") {
      TavernMedABS.updateVariablesOnABS();
    }
  };

  // ---------------------------------------------------------------------------
  // Plugin Commands (MV)
  // ---------------------------------------------------------------------------
  var _TMABS_Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _TMABS_Game_Interpreter_pluginCommand.call(this, command, args);

    if (!command) return;
    var cmd = command.toLowerCase();
    if (cmd !== "tavernmedabs") return;

    var sub = (args[0] || "").toLowerCase();

    if (sub === "log") {
      TavernMedABS.logStatus();

    } else if (sub === "pushvars") {
      // TavernMedABS PushVars varRank varTitle
      var vRank  = Number(args[1] || 0);
      var vTitle = Number(args[2] || 0);
      var rank   = TavernMedABS.getRank();
      var title  = TavernMedABS.getActiveTitleName(PLAYER_ACTOR_ID);
      TavernMedABS._setVar(vRank,  rank);
      TavernMedABS._setVar(vTitle, title);

    } else if (sub === "autoupdate") {
      // TavernMedABS AutoUpdate On / Off
      var flag = (args[1] || "").toLowerCase();
      if (flag === "on") {
        TavernMedABS.setAutoUpdate(true);
      } else if (flag === "off") {
        TavernMedABS.setAutoUpdate(false);
      }
    }
  };

  // ---------------------------------------------------------------------------
  // TavernCore module registration: "medabs"
  // ---------------------------------------------------------------------------
  if (window.TavernCore && typeof TavernCore.registerModule === "function") {
    var medabsModule = {};

    medabsModule.getRank = function(ctx, args) {
      return TavernMedABS.getRank();
    };

    medabsModule.getActiveTitleName = function(ctx, args) {
      var actorId = args && args.length ? Number(args[0] || PLAYER_ACTOR_ID) : PLAYER_ACTOR_ID;
      return TavernMedABS.getActiveTitleName(actorId);
    };

    // medabs.pushVars(ctx, [varRank, varTitle, actorId?])
    medabsModule.pushVars = function(ctx, args) {
      var vRank  = Number(args[0] || 0);
      var vTitle = Number(args[1] || 0);
      var actorId = args.length > 2 ? Number(args[2] || PLAYER_ACTOR_ID) : PLAYER_ACTOR_ID;

      var rank   = TavernMedABS.getRank();
      var title  = TavernMedABS.getActiveTitleName(actorId);

      TavernMedABS._setVar(vRank,  rank);
      TavernMedABS._setVar(vTitle, title);
      return null;
    };

    TavernCore.registerModule("medabs", medabsModule);
    dbg("Registered TavernCore module: 'medabs'");
  } else {
    dbg("TavernCore not found; 'medabs' module not registered. Global TavernMedABS still available.");
  }

})();