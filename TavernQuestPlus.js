//=============================================================================
// TavernQuestPlus.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.1 Extensions for TavernQuest: tracking, HUD/Medallion vars, and multi-map-aware hunt progress. 
 * @author Rick + LUCY
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 *
 * @param TrackNameVarId
 * @text Tracked Quest Name Var
 * @type variable
 * @default 0
 *
 * @param TrackSummaryVarId
 * @text Tracked Quest Summary Var
 * @type variable
 * @default 0
 *
 * @param ActiveCountVarId
 * @text Active Quest Count Var
 * @type variable
 * @default 0
 *
 * @param ReadyCountVarId
 * @text Ready-To-Turn-In Count Var
 * @type variable
 * @default 0
 *
 * @param HuntMapGate
 * @text Only Count Hunts On Template Map(s)
 * @type boolean
 * @default false
 * @desc If true, hunt progress only updates when the party is on a map listed in the quest's mapIds (or mapId).
 *
 * @help
 * ============================================================================
 * TavernQuestPlus.js
 * v1.1 - multi-map aware
 * ============================================================================
 * Extension layer for TavernQuest:
 *  - Tracks a single quest and exposes its data to variables.
 *  - Keeps variables in sync when kills or items change.
 *  - Optionally gates hunt progress by quest maps:
 *      * If inst.mapIds has values, any of those maps count.
 *      * If inst.mapIds is empty but inst.mapId > 0, only that map counts.
 *      * If both are empty/0, quest is global (no gating).
 *
 * Plugin Commands:
 *   TavernQuestPlus RefreshVars
 *   TavernQuestPlus TrackByUid <uid>
 *   TavernQuestPlus TrackByTemplate <templateId>
 *   TavernQuestPlus ClearTrack
 *
 * Requires:
 *   - TavernQuest.js
 *   - (optionally) TavernCore.js
 */

var Imported = Imported || {};
Imported.TavernQuestPlus = true;

var TavernQuestPlus = TavernQuestPlus || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernQuestPlus";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var DEBUG = String(params["DebugLogging"] || "false") === "true";

  var VAR_TRACK_NAME    = Number(params["TrackNameVarId"]    || 0) || 0;
  var VAR_TRACK_SUMMARY = Number(params["TrackSummaryVarId"] || 0) || 0;
  var VAR_ACTIVE_COUNT  = Number(params["ActiveCountVarId"]  || 0) || 0;
  var VAR_READY_COUNT   = Number(params["ReadyCountVarId"]   || 0) || 0;

  var HUNT_MAP_GATE     = String(params["HuntMapGate"] || "false") === "true";

  function log() {
    if (!DEBUG) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernQuestPlus]");
    console.log.apply(console, args);
  }

  //-------------------------------------------------------------------------
  // Internal storage on $gameSystem
  //-------------------------------------------------------------------------

  function tqpData() {
    if (!$gameSystem._tavernQuestPlus) {
      $gameSystem._tavernQuestPlus = {
        trackedUid: 0
      };
    }
    return $gameSystem._tavernQuestPlus;
  }

  TavernQuestPlus.getTrackedUid = function() {
    return tqpData().trackedUid || 0;
  };

  TavernQuestPlus.setTrackedUid = function(uid) {
    uid = Number(uid) || 0;
    tqpData().trackedUid = uid;
    log("Tracked quest UID set to", uid);
    this.refreshVariables();
  };

  TavernQuestPlus.clearTrackedUid = function() {
    tqpData().trackedUid = 0;
    log("Tracked quest cleared");
    this.refreshVariables();
  };

  //-------------------------------------------------------------------------
  // Helpers for summary strings
  //-------------------------------------------------------------------------

  TavernQuestPlus.buildSummary = function(inst) {
    if (!inst) return "";

    var parts = [];

    if (window.TavernQuest) {
      var huntText   = TavernQuest.huntSummary(inst);
      var gatherText = TavernQuest.gatherSummary(inst);
      if (huntText)   parts.push(huntText);
      if (gatherText) parts.push(gatherText);
    } else {
      parts.push("(quest system missing, somehow)");
    }

    return parts.join(" | ");
  };

  //-------------------------------------------------------------------------
  // Variable refresh core
  //-------------------------------------------------------------------------

  TavernQuestPlus.refreshVariables = function() {
    if (!window.$gameVariables || !window.TavernQuest) return;

    var v = $gameVariables;
    var act = TavernQuest.activeInstances ? TavernQuest.activeInstances() : [];
    var ready = TavernQuest.completableInstances ? TavernQuest.completableInstances() : [];

    if (VAR_ACTIVE_COUNT > 0) {
      v.setValue(VAR_ACTIVE_COUNT, act.length);
    }
    if (VAR_READY_COUNT > 0) {
      v.setValue(VAR_READY_COUNT, ready.length);
    }

    var trackedUid = this.getTrackedUid();
    var trackedInst = trackedUid ? TavernQuest.getInstance(trackedUid) : null;

    if (trackedInst && trackedInst.state !== "active") {
      trackedInst = null;
      this.clearTrackedUid();
      trackedUid = 0;
    }

    if (VAR_TRACK_NAME > 0) {
      var name = trackedInst ? trackedInst.name : "";
      v.setValue(VAR_TRACK_NAME, name);
    }

    if (VAR_TRACK_SUMMARY > 0) {
      var txt = trackedInst ? this.buildSummary(trackedInst) : "";
      v.setValue(VAR_TRACK_SUMMARY, txt);
    }

    log("Variables refreshed",
        "Active:", act.length,
        "Ready:", ready.length,
        "Tracked:", trackedUid);
  };

  TavernQuestPlus.afterProgressChanged = function() {
    this.refreshVariables();
  };

  //-------------------------------------------------------------------------
  // Tracking helpers
  //-------------------------------------------------------------------------

  TavernQuestPlus.trackByUid = function(uid) {
    uid = Number(uid) || 0;
    if (!uid || !window.TavernQuest) {
      this.clearTrackedUid();
      return;
    }
    var inst = TavernQuest.getInstance(uid);
    if (!inst || inst.state !== "active") {
      log("trackByUid: no active instance with uid", uid);
      this.clearTrackedUid();
      return;
    }
    this.setTrackedUid(uid);
  };

  TavernQuestPlus.trackByTemplate = function(templateId) {
    templateId = Number(templateId) || 0;
    if (!templateId || !window.TavernQuest) return;

    var act = TavernQuest.activeInstances ? TavernQuest.activeInstances() : [];
    for (var i = 0; i < act.length; i++) {
      var inst = act[i];
      if (inst.template === templateId) {
        this.setTrackedUid(inst.uid);
        return;
      }
    }
    log("trackByTemplate: no active instance with template", templateId);
  };

  //-------------------------------------------------------------------------
  // Hunt Map Gating (multi-map aware)
  //-------------------------------------------------------------------------

  TavernQuestPlus.makeHuntSnapshot = function() {
    var snap = {};
    if (!window.TavernQuest || !TavernQuest.activeInstances) return snap;
    var act = TavernQuest.activeInstances();
    for (var i = 0; i < act.length; i++) {
      var inst = act[i];
      if (!inst || !inst.hunt) continue;
      var arr = [];
      for (var j = 0; j < inst.hunt.length; j++) {
        arr.push(inst.hunt[j].current);
      }
      snap[inst.uid] = arr;
    }
    return snap;
  };

  TavernQuestPlus.applyHuntMapGate = function(snapshot) {
    if (!HUNT_MAP_GATE) return;
    if (!window.TavernQuest || !TavernQuest.getInstance) return;
    if (!window.$gameMap) return;

    var mapId = $gameMap.mapId();
    for (var uidStr in snapshot) {
      if (!snapshot.hasOwnProperty(uidStr)) continue;
      var uid = Number(uidStr);
      var inst = TavernQuest.getInstance(uid);
      if (!inst || !inst.hunt) continue;

      var ids = inst.mapIds || [];
      if (!ids || !ids.length) {
        var single = Number(inst.mapId || 0);
        if (!single) continue; // global quest, no gating
        ids = [single];
      }

      if (ids.indexOf(mapId) < 0) {
        var prev = snapshot[uidStr];
        for (var i = 0; i < inst.hunt.length && i < prev.length; i++) {
          inst.hunt[i].current = prev[i];
        }
        log("Hunt gated: restored progress for quest", uid,
            "on map", mapId, "not in", JSON.stringify(ids));
      }
    }
  };

  //-------------------------------------------------------------------------
  // Patch TavernQuest.onEnemyDefeated to add map gating + refresh
  //-------------------------------------------------------------------------

  if (window.TavernQuest && typeof TavernQuest.onEnemyDefeated === "function") {
    var _TQP_TQ_onEnemyDefeated = TavernQuest.onEnemyDefeated.bind(TavernQuest);
    TavernQuest.onEnemyDefeated = function(enemyId) {
      var snapshot = TavernQuestPlus.makeHuntSnapshot();
      _TQP_TQ_onEnemyDefeated(enemyId);
      TavernQuestPlus.applyHuntMapGate(snapshot);
      TavernQuestPlus.afterProgressChanged();
    };
    log("Hooked TavernQuest.onEnemyDefeated for gating & refresh.");
  } else {
    log("TavernQuest.onEnemyDefeated not found at load time. Check plugin order.");
  }

  //-------------------------------------------------------------------------
  // Patch Game_Party.gainItem to refresh quest vars on inventory change
  //-------------------------------------------------------------------------

  var _TQP_Game_Party_gainItem = Game_Party.prototype.gainItem;
  Game_Party.prototype.gainItem = function(item, amount, includeEquip) {
    _TQP_Game_Party_gainItem.call(this, item, amount, includeEquip);
    TavernQuestPlus.afterProgressChanged();
  };

  //-------------------------------------------------------------------------
  // Plugin Commands
  //-------------------------------------------------------------------------

  var _TQP_Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _TQP_Game_Interpreter_pluginCommand.call(this, command, args);

    if (command === "TavernQuestPlus") {
      var sub = (args[0] || "").toLowerCase();
      if (sub === "refreshvars") {
        TavernQuestPlus.refreshVariables();
      } else if (sub === "trackbyuid") {
        var uid = Number(args[1] || 0);
        TavernQuestPlus.trackByUid(uid);
      } else if (sub === "trackbytemplate") {
        var tid = Number(args[1] || 0);
        TavernQuestPlus.trackByTemplate(tid);
      } else if (sub === "cleartrack") {
        TavernQuestPlus.clearTrackedUid();
      }
    }
  };

  //-------------------------------------------------------------------------
  // TavernCore integration
  //-------------------------------------------------------------------------

  if (window.TavernCore && typeof TavernCore.register === "function") {
    TavernCore.register("questPlus", {
      refresh: function(interpreter, args) {
        TavernQuestPlus.refreshVariables();
      },
      trackUid: function(interpreter, args) {
        var uid = Number(args[0] || 0);
        TavernQuestPlus.trackByUid(uid);
      },
      trackTemplate: function(interpreter, args) {
        var tid = Number(args[0] || 0);
        TavernQuestPlus.trackByTemplate(tid);
      },
      clearTrack: function(interpreter, args) {
        TavernQuestPlus.clearTrackedUid();
      }
    });
    log("Registered TavernQuestPlus with TavernCore as 'questPlus'.");
  }

})();