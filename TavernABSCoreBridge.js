//=============================================================================
// TavernABSCoreBridge.js
//=============================================================================
/*:
 * @target MV MZ
 * @plugindesc v1.0 Core bridge between Alpha ABS and TavernCore. Exposes ABS state, variables, and helpers for other Tavern plugins. 
 * @author Rick + LUCY
 *
 * @param EnableBridge
 * @text Enable Bridge
 * @type boolean
 * @default true
 * @desc Master on/off for this bridge. If false, it does nothing and ABS behaves as usual.
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log ABS state changes (map/active/target) to the console.
 *
 * @param AutoUpdateVariables
 * @text Auto Update Variables
 * @type boolean
 * @default true
 * @desc If true, the bridge will automatically write ABS state into the configured game variables every map frame.
 *
 * @param Var_IsABSMap
 * @text Var: Is ABS Map?
 * @type variable
 * @default 0
 * @desc Game Variable to store 1 if current map is ABS, 0 otherwise. 0 = disabled.
 *
 * @param Var_IsABSSessionActive
 * @text Var: ABS Session Active?
 * @type variable
 * @default 0
 * @desc Game Variable to store 1 if ABS session is active, 0 otherwise. 0 = disabled.
 *
 * @param Var_HasPlayerTarget
 * @text Var: Has Player Target?
 * @type variable
 * @default 0
 * @desc Game Variable to store 1 if ABS player has a valid target, 0 otherwise. 0 = disabled.
 *
 * @param Var_LastABSMapId
 * @text Var: Last ABS Map ID
 * @type variable
 * @default 0
 * @desc Game Variable to store last known ABS mapId (BattleManagerABS._absMapId). 0 = disabled.
 *
 * @help
 * ============================================================================
 * TavernABSCoreBridge.js
 * ============================================================================
 * This plugin is the "core bridge" between Alpha ABS and the Tavern* ecosystem.
 *
 * It:
 *  - Wraps Alpha ABS state and helpers into a single object: TavernABSCore.
 *  - Optionally auto-writes key ABS state into game variables every Map update.
 *  - Registers a TavernCore module "abs" so other Tavern plugins can call:
 *        TavernCore.exec("abs", "isABSMap", this, []);
 *        TavernCore.exec("abs", "setVars", this, [10,11,12,13]);
 *  - Provides simple MV plugin commands (TavernABSCore ...) for events.
 *
 * --------------------------------------------------------------------------
 * RUNTIME API (GLOBAL)
 * --------------------------------------------------------------------------
 *   TavernABSCore.isABSMap()
 *     -> true if $gameMap.isABS() is true.
 *
 *   TavernABSCore.isABSContext()
 *     -> true if AlphaABS.isABS() is true
 *        (Scene_Map + ABS map, according to Alpha ABS).
 *
 *   TavernABSCore.isABSSessionActive()
 *     -> true if AlphaABS.isABS() and BattleManagerABS._ready is true.
 *
 *   TavernABSCore.hasPlayerTarget()
 *     -> true if BattleManagerABS.getPlayerTarget() returns a living/active target.
 *
 *   TavernABSCore.getPlayerTarget()
 *     -> raw target object (ABS battler / character) or null.
 *
 *   TavernABSCore.clearPlayerTarget()
 *     -> calls BattleManagerABS.resetPlayerTarget().
 *
 *   TavernABSCore.getLastABSMapId()
 *     -> Last ABS mapId known to BattleManagerABS, or 0.
 *
 *   TavernABSCore.updateFromSceneMap()
 *     -> Called automatically each Scene_Map.update; writes to variables if enabled.
 *
 * --------------------------------------------------------------------------
 * TAVERNCORE MODULE ("abs")
 * --------------------------------------------------------------------------
 * Only if TavernCore is present and has .registerModule:
 *
 *   TavernCore.exec("abs", "isABSMap", this, [])
 *   -> returns boolean
 *
 *   TavernCore.exec("abs", "isABSContext", this, [])
 *   -> boolean
 *
 *   TavernCore.exec("abs", "isABSSessionActive", this, [])
 *   -> boolean
 *
 *   TavernCore.exec("abs", "hasPlayerTarget", this, [])
 *   -> boolean
 *
 *   TavernCore.exec("abs", "setVars", this, [varIsMap, varIsActive, varHasTarget, varLastMap])
 *   -> writes all four states into given variable IDs (numbers or strings). Returns undefined.
 *
 * This lets other Tavern* extensions (Loot, Respawn, Medallion, etc.) poke ABS
 * through ONE consistent API, instead of reaching into Alpha ABS internals.
 *
 * --------------------------------------------------------------------------
 * PLUGIN COMMANDS (MV)
 * --------------------------------------------------------------------------
 *   TavernABSCore SetVars varIsMap varIsActive varHasTarget varLastMap
 *     - Immediately writes all four ABS states into the specified variables.
 *       Use 0 to skip a specific variable if you don't care about it.
 *
 *   TavernABSCore ClearPlayerTarget
 *     - Calls BattleManagerABS.resetPlayerTarget().
 *
 *   TavernABSCore LogStatus
 *     - Logs current core ABS state to the console.
 *
 *   TavernABSCore AutoUpdate On
 *   TavernABSCore AutoUpdate Off
 *     - Enables or disables the AutoUpdateVariables behavior at runtime.
 *
 * Command names are case-insensitive.
 *
 * --------------------------------------------------------------------------
 * ORDER
 * --------------------------------------------------------------------------
 * 1) Alpha ABS
 * 2) TavernCore
 * 3) TavernABSCoreBridge
 * 4) Other Tavern ABS-related extensions (LootBridge, RespawnBridge, etc.)
 *
 * ============================================================================
 */

var Imported = Imported || {};
Imported.TavernABSCoreBridge = true;

var TavernABSCore = window.TavernABSCore || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernABSCoreBridge";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var ENABLE_BRIDGE      = String(params["EnableBridge"]      || "true") === "true";
  var DEBUG_LOGGING      = String(params["DebugLogging"]      || "false") === "true";
  var AUTO_UPDATE_VARS   = String(params["AutoUpdateVariables"] || "true") === "true";

  var VAR_IS_ABS_MAP     = Number(params["Var_IsABSMap"]            || 0);
  var VAR_IS_ABS_ACTIVE  = Number(params["Var_IsABSSessionActive"]  || 0);
  var VAR_HAS_TARGET     = Number(params["Var_HasPlayerTarget"]     || 0);
  var VAR_LAST_ABS_MAP   = Number(params["Var_LastABSMapId"]        || 0);

  // ---------------------------------------------------------------------------
  // Safety: bail cleanly if ABS isn't there
  // ---------------------------------------------------------------------------
  if (!ENABLE_BRIDGE) {
    console.log("TavernABSCoreBridge: Bridge disabled via parameters.");
    return;
  }

  if (typeof AlphaABS === "undefined" ||
      !AlphaABS.LIBS ||
      !AlphaABS.LIBS.BattleManagerABS) {
    console.error("TavernABSCoreBridge: Alpha ABS not found. Bridge will not do anything.");
    return;
  }

  var BattleManagerABS = AlphaABS.LIBS.BattleManagerABS;

  // ---------------------------------------------------------------------------
  // Core object: TavernABSCore
  // ---------------------------------------------------------------------------

  // Internal state tracking, mainly for debug / edge transitions
  TavernABSCore._config = {
    debug: DEBUG_LOGGING,
    autoUpdate: AUTO_UPDATE_VARS,
    varIsMap: VAR_IS_ABS_MAP,
    varIsActive: VAR_IS_ABS_ACTIVE,
    varHasTarget: VAR_HAS_TARGET,
    varLastMap: VAR_LAST_ABS_MAP
  };

  TavernABSCore._last = {
    isMap: null,
    isActive: null,
    hasTarget: null,
    lastMapId: null
  };

  function dbg() {
    if (!TavernABSCore._config.debug) return;
    if (arguments.length === 1) {
      console.log("[TavernABSCore]", arguments[0]);
    } else {
      var args = Array.prototype.slice.call(arguments);
      args.unshift("[TavernABSCore]");
      console.log.apply(console, args);
    }
  }

  TavernABSCore.isABSMap = function() {
    if (!$gameMap || typeof $gameMap.isABS !== "function") return false;
    try {
      return !!$gameMap.isABS();
    } catch (e) {
      console.error(e);
      return false;
    }
  };

  TavernABSCore.isABSContext = function() {
    if (typeof AlphaABS === "undefined" || typeof AlphaABS.isABS !== "function") return false;
    try {
      return !!AlphaABS.isABS();
    } catch (e) {
      console.error(e);
      return false;
    }
  };

  TavernABSCore.isABSSessionActive = function() {
    if (!BattleManagerABS) return false;
    try {
      return this.isABSContext() && !!BattleManagerABS._ready;
    } catch (e) {
      console.error(e);
      return false;
    }
  };

  TavernABSCore.getPlayerTarget = function() {
    if (!BattleManagerABS || typeof BattleManagerABS.getPlayerTarget !== "function") return null;
    try {
      return BattleManagerABS.getPlayerTarget();
    } catch (e) {
      console.error(e);
      return null;
    }
  };

  TavernABSCore.hasPlayerTarget = function() {
    var t = this.getPlayerTarget();
    if (!t) return false;
    try {
      if (typeof t.inActive === "function") {
        return !!t.inActive();
      }
      return true;
    } catch (e) {
      console.error(e);
      return true; // if there's a target object, we assume "yes" unless it explodes
    }
  };

  TavernABSCore.clearPlayerTarget = function() {
    if (!BattleManagerABS || typeof BattleManagerABS.resetPlayerTarget !== "function") return;
    try {
      BattleManagerABS.resetPlayerTarget();
    } catch (e) {
      console.error(e);
    }
  };

  TavernABSCore.getLastABSMapId = function() {
    if (!BattleManagerABS) return 0;
    try {
      return BattleManagerABS._absMapId || 0;
    } catch (e) {
      console.error(e);
      return 0;
    }
  };

  TavernABSCore.setAutoUpdate = function(flag) {
    this._config.autoUpdate = !!flag;
    dbg("AutoUpdateVariables =", this._config.autoUpdate);
  };

  TavernABSCore._setVar = function(id, value) {
    if (!id || id <= 0) return;
    if (!$gameVariables) return;
    try {
      $gameVariables.setValue(id, value);
    } catch (e) {
      console.error(e);
    }
  };

  // Called from Scene_Map.update
  TavernABSCore.updateFromSceneMap = function() {
    if (!this._config.autoUpdate) return;
    if (!$gameMap || !$gameParty) return;

    var isMap    = this.isABSMap();
    var isActive = this.isABSSessionActive();
    var hasTgt   = this.hasPlayerTarget();
    var lastMap  = this.getLastABSMapId();

    this._setVar(this._config.varIsMap,    isMap    ? 1 : 0);
    this._setVar(this._config.varIsActive, isActive ? 1 : 0);
    this._setVar(this._config.varHasTarget,hasTgt   ? 1 : 0);
    this._setVar(this._config.varLastMap,  lastMap);

    // Debug state changes only
    if (this._last.isMap !== isMap) {
      this._last.isMap = isMap;
      dbg("isABSMap ->", isMap);
    }
    if (this._last.isActive !== isActive) {
      this._last.isActive = isActive;
      dbg("isABSSessionActive ->", isActive);
    }
    if (this._last.hasTarget !== hasTgt) {
      this._last.hasTarget = hasTgt;
      dbg("hasPlayerTarget ->", hasTgt);
    }
    if (this._last.lastMapId !== lastMap) {
      this._last.lastMapId = lastMap;
      dbg("lastABSMapId ->", lastMap);
    }
  };

  TavernABSCore.logStatus = function() {
    dbg("Status:", {
      isABSMap: this.isABSMap(),
      isABSContext: this.isABSContext(),
      isABSSessionActive: this.isABSSessionActive(),
      hasPlayerTarget: this.hasPlayerTarget(),
      lastABSMapId: this.getLastABSMapId()
    });
  };

  // ---------------------------------------------------------------------------
  // Integrate with Scene_Map.update
  // ---------------------------------------------------------------------------
  var _TABS_Scene_Map_update = Scene_Map.prototype.update;
  Scene_Map.prototype.update = function() {
    _TABS_Scene_Map_update.call(this);
    if (ENABLE_BRIDGE && typeof TavernABSCore.updateFromSceneMap === "function") {
      TavernABSCore.updateFromSceneMap();
    }
  };

  // ---------------------------------------------------------------------------
  // Plugin Commands (MV)
  // ---------------------------------------------------------------------------
  var _TABS_Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _TABS_Game_Interpreter_pluginCommand.call(this, command, args);

    if (!ENABLE_BRIDGE) return;

    if (!command) return;
    var cmd = command.toLowerCase();
    if (cmd !== "tavernabscore") return;

    var sub = (args[0] || "").toLowerCase();

    if (sub === "setvars") {
      // TavernABSCore SetVars varIsMap varIsActive varHasTarget varLastMap
      var vIsMap    = Number(args[1] || 0);
      var vIsActive = Number(args[2] || 0);
      var vHasTgt   = Number(args[3] || 0);
      var vLastMap  = Number(args[4] || 0);

      TavernABSCore._setVar(vIsMap,    TavernABSCore.isABSMap()            ? 1 : 0);
      TavernABSCore._setVar(vIsActive, TavernABSCore.isABSSessionActive()  ? 1 : 0);
      TavernABSCore._setVar(vHasTgt,   TavernABSCore.hasPlayerTarget()     ? 1 : 0);
      TavernABSCore._setVar(vLastMap,  TavernABSCore.getLastABSMapId()         );

    } else if (sub === "clearplayertarget") {
      TavernABSCore.clearPlayerTarget();

    } else if (sub === "logstatus") {
      TavernABSCore.logStatus();

    } else if (sub === "autoupdate") {
      // TavernABSCore AutoUpdate On / Off
      var flag = (args[1] || "").toLowerCase();
      if (flag === "on") {
        TavernABSCore.setAutoUpdate(true);
      } else if (flag === "off") {
        TavernABSCore.setAutoUpdate(false);
      }
    }
  };

  // ---------------------------------------------------------------------------
  // TavernCore Module Registration ("abs")
  // ---------------------------------------------------------------------------
  if (window.TavernCore && typeof TavernCore.registerModule === "function") {
    var absModule = {};

    absModule.isABSMap = function(ctx, args) {
      return TavernABSCore.isABSMap();
    };

    absModule.isABSContext = function(ctx, args) {
      return TavernABSCore.isABSContext();
    };

    absModule.isABSSessionActive = function(ctx, args) {
      return TavernABSCore.isABSSessionActive();
    };

    absModule.hasPlayerTarget = function(ctx, args) {
      return TavernABSCore.hasPlayerTarget();
    };

    absModule.getLastABSMapId = function(ctx, args) {
      return TavernABSCore.getLastABSMapId();
    };

    // abs.setVars(ctx, [varIsMap, varIsActive, varHasTarget, varLastMap])
    absModule.setVars = function(ctx, args) {
      args = args || [];
      var vIsMap    = Number(args[0] || 0);
      var vIsActive = Number(args[1] || 0);
      var vHasTgt   = Number(args[2] || 0);
      var vLastMap  = Number(args[3] || 0);

      TavernABSCore._setVar(vIsMap,    TavernABSCore.isABSMap()           ? 1 : 0);
      TavernABSCore._setVar(vIsActive, TavernABSCore.isABSSessionActive() ? 1 : 0);
      TavernABSCore._setVar(vHasTgt,   TavernABSCore.hasPlayerTarget()    ? 1 : 0);
      TavernABSCore._setVar(vLastMap,  TavernABSCore.getLastABSMapId()        );
    };

    TavernCore.registerModule("abs", absModule);
    dbg("Registered TavernCore module: 'abs'");
  } else {
    dbg("TavernCore not found, 'abs' module not registered. Global TavernABSCore still available.");
  }

})();