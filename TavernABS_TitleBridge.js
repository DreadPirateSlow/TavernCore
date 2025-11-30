//=============================================================================
// TavernABS_TitleBridge.js
//=============================================================================
/*:
 * @target MV MZ
 * @plugindesc v2.0 Apply TavernMedallion title ABS effects by Title ID: move speed & damage modifiers. 
 * @author Rick + LUCY
 *
 * @param EnableBridge
 * @text Enable Bridge
 * @type boolean
 * @default true
 * @desc Master on/off for this Title?ABS bridge.
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log title ID detection & ABS effect application to console.
 *
 * @param PlayerActorId
 * @text Player Actor ID
 * @type number
 * @min 1
 * @default 1
 * @desc Actor ID treated as the player for title effects. You said 1 is the player, so: 1.
 *
 * @param TitleABSEffects
 * @text Title ABS Effects
 * @type struct<TitleABSEffect>[]
 * @default []
 * @desc Per-title ABS effects mapped by Title ID from TavernMedallion.
 *
 */
/*~struct~TitleABSEffect:
 * @param TitleId
 * @text Title ID
 * @type number
 * @min 1
 * @default 1
 * @desc The numeric Title ID from TavernMedallion's Title Definitions for this title.
 *
 * @param MoveSpeedBonus
 * @text Move Speed Bonus
 * @type number
 * @decimals 2
 * @default 0
 * @desc This value is ADDED to the player's move speed. Example: 0.50 = noticeably faster.
 *
 * @param DamageDealt
 * @text Damage Dealt Modifier
 * @type string
 * @default 
 * @desc Either a multiplier (1.25) or a percent (+25% / -20%). Leave blank for no change.
 *
 * @param DamageTaken
 * @text Damage Taken Modifier
 * @type string
 * @default 
 * @desc Same rules as DamageDealt, but applied to damage RECEIVED by the actor. Leave blank for no change.
 */

var Imported = Imported || {};
Imported.TavernABS_TitleBridge = true;

var TavernABSTitle = window.TavernABSTitle || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernABS_TitleBridge";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var ENABLE_BRIDGE   = String(params["EnableBridge"] || "true") === "true";
  var DEBUG_LOGGING   = String(params["DebugLogging"] || "false") === "true";
  var PLAYER_ACTOR_ID = Number(params["PlayerActorId"] || 1) || 1;

  if (!ENABLE_BRIDGE) {
    console.log("TavernABS_TitleBridge: Bridge disabled via parameters.");
    return;
  }

  function dbg() {
    if (!DEBUG_LOGGING) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernABSTitle]");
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
  // Parse TitleABSEffects parameter into config: titleId -> effects
  // ---------------------------------------------------------------------------

  function parseNumber(str) {
    if (str == null) return NaN;
    if (typeof str === "number") return str;
    return parseFloat(String(str));
  }

  function parseDamageMultString(raw) {
    if (!raw) return null;
    var s = String(raw).trim();
    if (!s.length) return null;

    // Check if it has '%' sign
    var hasPercent = /%$/.test(s);
    s = s.replace(/%$/, "").trim();

    var val = parseNumber(s);
    if (isNaN(val)) return null;

    if (hasPercent) {
      // Interpret as percent change: +25 => 1.25, -20 => 0.8
      return (100 + val) / 100;
    } else {
      // If no '%' but absolute value is big, treat as percent too, otherwise multiplier.
      // Example: 25 => 1.25, 1.25 => 1.25
      if (Math.abs(val) > 5) {
        return (100 + val) / 100;
      } else {
        return val;
      }
    }
  }

  TavernABSTitle._config = {
    byTitleId: {}
  };

  (function loadConfig() {
    var raw = params["TitleABSEffects"];
    if (!raw) return;

    var arr;
    try {
      arr = JSON.parse(raw);
    } catch (e) {
      console.error("TavernABS_TitleBridge: failed to parse TitleABSEffects param", e);
      return;
    }

    if (!Array.isArray(arr)) return;

    arr.forEach(function(entry) {
      if (!entry) return;
      var obj;
      try {
        obj = JSON.parse(entry);
      } catch (e2) {
        console.error("TavernABS_TitleBridge: failed to parse a TitleABSEffect struct", e2);
        return;
      }
      if (!obj) return;

      var id   = Number(obj.TitleId || 0);
      if (!id) return;

      var move = parseNumber(obj.MoveSpeedBonus || 0);
      if (isNaN(move)) move = 0;

      var dealtMult = parseDamageMultString(obj.DamageDealt || "");
      var takenMult = parseDamageMultString(obj.DamageTaken || "");

      TavernABSTitle._config.byTitleId[id] = {
        moveSpeedBonus: move || 0,
        damageDealtMult: dealtMult != null ? dealtMult : 1.0,
        damageTakenMult: takenMult != null ? takenMult : 1.0
      };
    });

    dbg("Loaded TitleABSEffects config:", TavernABSTitle._config.byTitleId);
  })();

  // ---------------------------------------------------------------------------
  // Internal state: per-actor effective ABS title effects
  // ---------------------------------------------------------------------------

  TavernABSTitle._effectsByActor = {};
  TavernABSTitle._cachedTitleId  = null;

  function defaultEffects() {
    return {
      moveSpeedBonus: 0,
      damageDealtMult: 1.0,
      damageTakenMult: 1.0
    };
  }

  TavernABSTitle.getEffectsForActor = function(actorId) {
    if (!this._effectsByActor[actorId]) {
      this._effectsByActor[actorId] = defaultEffects();
    }
    return this._effectsByActor[actorId];
  };

  TavernABSTitle.getMoveSpeedBonusForActor = function(actorId) {
    var eff = this.getEffectsForActor(actorId);
    return eff.moveSpeedBonus || 0;
  };

  TavernABSTitle.getDamageDealtMultForActor = function(actorId) {
    var eff = this.getEffectsForActor(actorId);
    return eff.damageDealtMult || 1.0;
  };

  TavernABSTitle.getDamageTakenMultForActor = function(actorId) {
    var eff = this.getEffectsForActor(actorId);
    return eff.damageTakenMult || 1.0;
  };

  // ---------------------------------------------------------------------------
  // Get Active Title ID (by actor)
  // ---------------------------------------------------------------------------

  function getActorById(actorId) {
    if (window.$gameActors && typeof $gameActors.actor === "function") {
      return $gameActors.actor(actorId);
    }
    return null;
  }

  function getActiveTitleIdForActor(actorId) {
    actorId = actorId || PLAYER_ACTOR_ID;

    // 1) Prefer Medallion's direct API if it exists.
    if (window.TavernMedallion) {
      try {
        if (typeof TavernMedallion.getActiveTitleId === "function") {
          var id1 = TavernMedallion.getActiveTitleId(actorId);
          if (id1 != null) return Number(id1) || 0;
        }
        if (typeof TavernMedallion.getActiveTitle === "function") {
          var t = TavernMedallion.getActiveTitle(actorId);
          if (t && (t.id != null || t.titleId != null)) {
            return Number(t.id != null ? t.id : t.titleId) || 0;
          }
        }
      } catch (e) {
        console.error("TavernABS_TitleBridge: error calling TavernMedallion APIs", e);
      }
    }

    // 2) Fallback: check actor fields that might store title ID.
    var actor = getActorById(actorId);
    if (actor) {
      if (actor._tavernActiveTitleId != null) {
        return Number(actor._tavernActiveTitleId) || 0;
      }
      if (actor._tavernTitleId != null) {
        return Number(actor._tavernTitleId) || 0;
      }
      if (actor._tavernMedallionTitleId != null) {
        return Number(actor._tavernMedallionTitleId) || 0;
      }
    }

    return 0;
  }

  // ---------------------------------------------------------------------------
  // Rebuild effects for actor when title ID changes
  // ---------------------------------------------------------------------------

  function rebuildEffectsForActor(actorId) {
    var titleId = getActiveTitleIdForActor(actorId);
    var eff = defaultEffects();

    if (!titleId) {
      TavernABSTitle._effectsByActor[actorId] = eff;
      dbg("No active title ID for actor", actorId, "? reset effects.");
      return;
    }

    var cfg = TavernABSTitle._config.byTitleId[titleId];
    if (!cfg) {
      TavernABSTitle._effectsByActor[actorId] = eff;
      dbg("No ABS config for title ID", titleId, "? reset effects.");
      return;
    }

    TavernABSTitle._effectsByActor[actorId] = {
      moveSpeedBonus: cfg.moveSpeedBonus || 0,
      damageDealtMult: cfg.damageDealtMult || 1.0,
      damageTakenMult: cfg.damageTakenMult || 1.0
    };

    dbg("Rebuilt ABS title effects for actor", actorId, "titleId:", titleId, "effects:", TavernABSTitle._effectsByActor[actorId]);
  }

  // ---------------------------------------------------------------------------
  // Auto-detect title ID change on ABS maps
  // ---------------------------------------------------------------------------

  TavernABSTitle.updateOnMap = function() {
    if (!isABSActive()) return;

    var currentId = getActiveTitleIdForActor(PLAYER_ACTOR_ID) || 0;
    if (currentId !== this._cachedTitleId) {
      this._cachedTitleId = currentId;
      rebuildEffectsForActor(PLAYER_ACTOR_ID);
    }
  };

  var _TABST_Scene_Map_update = Scene_Map.prototype.update;
  Scene_Map.prototype.update = function() {
    _TABST_Scene_Map_update.call(this);
    if (!ENABLE_BRIDGE) return;
    if (typeof TavernABSTitle.updateOnMap === "function") {
      TavernABSTitle.updateOnMap();
    }
  };

  // ---------------------------------------------------------------------------
  // Hook Game_Player movement speed
  // ---------------------------------------------------------------------------

  var _TABST_Game_Player_realMoveSpeed = Game_Player.prototype.realMoveSpeed;
  Game_Player.prototype.realMoveSpeed = function() {
    var base = _TABST_Game_Player_realMoveSpeed.call(this);
    try {
      var bonus = TavernABSTitle.getMoveSpeedBonusForActor
        ? TavernABSTitle.getMoveSpeedBonusForActor(PLAYER_ACTOR_ID)
        : 0;
      return base + (bonus || 0);
    } catch (e) {
      console.error(e);
      return base;
    }
  };

  // ---------------------------------------------------------------------------
  // Hook Game_Action damage (ABS-only)
  // ---------------------------------------------------------------------------

  var _TABST_Game_Action_makeDamageValue = Game_Action.prototype.makeDamageValue;
  Game_Action.prototype.makeDamageValue = function(target, critical) {
    var base = _TABST_Game_Action_makeDamageValue.call(this, target, critical);

    try {
      if (!ENABLE_BRIDGE) return base;
      if (!isABSActive()) return base;

      var subject = this.subject ? this.subject() : null;
      var final = base;

      // Outgoing damage: actor with title
      if (subject && subject.isActor && subject.isActor()) {
        var actorId = subject.actorId ? subject.actorId() : null;
        if (actorId) {
          var dealtMult = TavernABSTitle.getDamageDealtMultForActor
            ? TavernABSTitle.getDamageDealtMultForActor(actorId)
            : 1.0;
          final *= (dealtMult || 1.0);
        }
      }

      // Incoming damage: actor with title
      if (target && target.isActor && target.isActor()) {
        var tActorId = target.actorId ? target.actorId() : null;
        if (tActorId) {
          var takenMult = TavernABSTitle.getDamageTakenMultForActor
            ? TavernABSTitle.getDamageTakenMultForActor(tActorId)
            : 1.0;
          final *= (takenMult || 1.0);
        }
      }

      return Math.round(final);
    } catch (e) {
      console.error("TavernABS_TitleBridge: error in damage hook", e);
      return base;
    }
  };

})();