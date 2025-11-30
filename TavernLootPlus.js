/*:
 * @plugindesc v1.0 - TavernLootPlus: variables, switches & fixed table loot for TavernCore/TavernLoot. @author Rick+LUCY
 *
 * @param LootTables
 * @text Loot Tables (PLUS)
 * @type struct<PlusLootTable>[]
 * @default []
 * @desc Predefined loot tables handled by TavernLootPlus (independent of TavernLoot's own tables).
 *
 * @param DefaultMessageEnabled
 * @text Default Show Loot Message
 * @type boolean
 * @default true
 *
 * @param DefaultShowNoLootMessage
 * @text Default Show No-Loot Message
 * @type boolean
 * @default true
 *
 * @param DefaultPlayNoLootSE
 * @text Default Play No-Loot SE
 * @type boolean
 * @default true
 *
 * @param NoLootSE
 * @text No-Loot SE
 * @type file
 * @dir audio/se/
 * @default
 *
 * @param NoLootMessageText
 * @text No-Loot Message Text
 * @type text
 * @default You found nothing of value.
 *
 * @param DebugMode
 * @text Debug Mode
 * @type boolean
 * @default false
 *
 * @help
 * ============================================================================
 * TavernLootPlus.js
 * ============================================================================
 * Requires:
 *   - TavernCore.js
 *   - (Optionally) TavernLoot.js for event-based loot
 *
 * PURPOSE:
 *   1) Adds VAR and SWITCH control for <TavernLoot> blocks:
 *        var: v50 25
 *        var: v8 +30, v12 -7
 *        var: v14 *v10, v18 -v5
 *
 *        swi: 10 on, 8 off
 *
 *   2) Provides a FIXED table system:
 *        - Tables defined in THIS plugin's LootTables param.
 *        - Rolled via:
 *            TavernCore.exec("lootplus", "rolltable", this, ["TableName"]);
 *
 * ---------------------------------------------------------------------------
 * 1. HOW TO USE VARIABLE & SWITCH CONTROL
 * ---------------------------------------------------------------------------
 *
 * In an event page, inside a <TavernLoot> block:
 *
 *   <TavernLoot>
 *   item: 1
 *   gold: +50
 *
 *   var: v50 25
 *   var: v8 +30, v12 -7
 *   var: v14 *v10, v18 -v5
 *
 *   swi: 10 on, 8 off
 *   </TavernLoot>
 *
 * Then in the event commands:
 *
 *   ? Script:
 *       TavernCore.exec("loot", "rollevent", this);      // Items/gold/exp/params
 *       TavernCore.exec("lootplus", "rollevent", this);  // Vars & switches
 *
 * SYNTAX: var:
 *   var: v<ID> <expr>, v<ID> <expr>, ...
 *
 *   Examples:
 *     var: v50 25
 *         ? $gameVariables[50] = 25
 *
 *     var: v8 +30, v12 -7
 *         ? v8 = v8 + 30
 *         ? v12 = v12 - 7
 *
 *     var: v14 *v10, v18 -v5
 *         ? v14 = v14 * v10
 *         ? v18 = v18 - v5
 *
 *   Supported RHS expressions:
 *     - Plain number:
 *         25       ? set to 25
 *        -10       ? set to -10
 *
 *     - Operator + number:
 *         +30      ? add 30
 *         -7       ? subtract 7
 *         *3       ? multiply by 3
 *         /2       ? integer divide by 2
 *
 *     - Operator + variable:
 *         +v10     ? add value of variable 10
 *         -v5      ? subtract value of variable 5
 *         *v10     ? multiply by value of variable 10
 *         /v7      ? integer divide by value of variable 7 (if non-zero)
 *
 *   Notes:
 *     - Division uses integer division (truncates toward 0).
 *     - Division by 0 is ignored (no change).
 *
 * SYNTAX: swi:
 *   swi: ID on, ID off, ...
 *
 *   Example:
 *     swi: 10 on, 8 off
 *       ? switch 10 = ON
 *       ? switch 8  = OFF
 *
 * ---------------------------------------------------------------------------
 * 2. FIXED TABLE SYSTEM (TavernLootPlus tables)
 * ---------------------------------------------------------------------------
 *
 * Tables are defined in THIS plugin's parameters under LootTables:
 *
 *   name: GoblinCache
 *   data:
 *     chance: 1/2
 *     item: 1
 *     gold: +10
 *     var: v50 +5
 *     swi: 10 on
 *     message: true
 *
 * Then from an event:
 *
 *   ? Script:
 *       TavernCore.exec("lootplus", "rolltable", this, ["GoblinCache"]);
 *
 * This roll:
 *   - Handles items/weapons/armors/gold/EXP/params exactly like a block.
 *   - Applies var: and swi: with the same syntax as above.
 *   - Shows messages using this plugin's DefaultMessageEnabled / etc.
 *
 * NOTE:
 *   This table system is FULLY INDEPENDENT from TavernLoot.js's LootTables.
 *   Old/broken tables in TavernLoot will not affect this.
 *
 * ---------------------------------------------------------------------------
 * 3. ACTIONS IN MODULE "lootplus"
 * ---------------------------------------------------------------------------
 *
 * Registered module name: "lootplus"
 *
 * Actions:
 *
 *   1) "rollevent"
 *      - Scans current event's command list for <TavernLoot> blocks.
 *      - Only processes:
 *          chance:
 *          var:
 *          swi:
 *      - Does NOT give items/gold/exp/etc. (that's TavernLoot's job).
 *
 *      Usage:
 *        ? Script:
 *            TavernCore.exec("lootplus", "rollevent", this);
 *
 *   2) "rolltable"
 *      - Rolls a named table from TavernLootPlus's LootTables param.
 *      - Handles ALL standard loot syntax plus var:/swi:.
 *
 *      Usage:
 *        ? Script:
 *            TavernCore.exec("lootplus", "rolltable", this, ["TableName"]);
 *
 * ---------------------------------------------------------------------------
 * 4. GLOBAL ENABLE FLAG (shared with TavernLoot)
 * ---------------------------------------------------------------------------
 *
 *   $gameSystem._tavernLootEnabled
 *
 *   - If false: LootPlus actions do nothing.
 *   - If true or undefined: normal behavior.
 *
 *   You can toggle with Script:
 *     $gameSystem._tavernLootEnabled = false;
 *     $gameSystem._tavernLootEnabled = true;
 *
 * ============================================================================
 */

 /*~struct~PlusLootTable:
  * @param name
  * @text Table Name
  * @type text
  *
  * @param data
  * @text Loot Rules
  * @type note
  * @desc Lines as if inside <TavernLoot>...</TavernLoot> (no tags).
  */

(function() {
    "use strict";

    if (!window.TavernCore) {
        console.error("TavernLootPlus requires TavernCore.js. Load TavernCore before this plugin.");
        return;
    }

    var PLUGIN_NAME = "TavernLootPlus";
    var params = PluginManager.parameters(PLUGIN_NAME);

    var DEFAULT_MESSAGE_ENABLED      = String(params["DefaultMessageEnabled"] || "true") === "true";
    var DEFAULT_SHOW_NO_LOOT_MESSAGE = String(params["DefaultShowNoLootMessage"] || "true") === "true";
    var DEFAULT_PLAY_NO_LOOT_SE      = String(params["DefaultPlayNoLootSE"] || "true") === "true";
    var NO_LOOT_SE_NAME              = String(params["NoLootSE"] || "").trim();
    var NO_LOOT_MESSAGE_TEXT         = String(params["NoLootMessageText"] || "You found nothing of value.");
    var DEBUG_MODE                   = String(params["DebugMode"] || "false") === "true";

    var rawTables;
    try {
        rawTables = JSON.parse(params["LootTables"] || "[]");
    } catch(e) {
        rawTables = [];
    }

    var LootTables = rawTables.map(function(entry) {
        try {
            var obj   = JSON.parse(entry);
            var name  = obj.name || "";
            var data  = obj.data || "";
            var lines = data ? data.split(/\r?\n/) : [];
            return { name: name, lines: lines };
        } catch(e) {
            return { name: "", lines: [] };
        }
    });

    function tlpLog() {
        if (!DEBUG_MODE) return;
        console.log.apply(console, arguments);
    }

    // -------------------------------------------------------------------------
    // Gold / EXP helpers (same grammar as TavernLoot)
    // -------------------------------------------------------------------------
    function evalSimpleExpr(expr, pgold) {
        expr = (expr || "").trim();
        if (!expr) return 0;

        var tokens = expr.split(/\s+/);
        var idx = 0;
        var result = 0;
        var baseP = 0;

        if (tokens[0].toLowerCase() === "pgold") {
            result = pgold;
            baseP  = pgold;
            idx    = 1;
        }

        for (; idx < tokens.length; idx++) {
            var t = tokens[idx];
            if (!t) continue;
            var m = t.match(/^([+\-])(\d+)(%)?$/);
            if (!m) continue;

            var sign = (m[1] === "+") ? 1 : -1;
            var num  = Number(m[2] || 0);
            var isPct = !!m[3];

            if (isPct) {
                var delta = Math.floor(baseP * num / 100);
                result += sign * delta;
            } else {
                result += sign * num;
            }
        }
        return result;
    }

    function evalGoldToken(token, pgold) {
        token = (token || "").trim();
        if (!token) return 0;

        var mRange = token.match(/^\[\s*(.+?)\s-\s(.+?)\s*\]$/);
        if (mRange) {
            var lowExpr  = mRange[1].trim();
            var highExpr = mRange[2].trim();
            var lowVal   = evalSimpleExpr(lowExpr, pgold);
            var highVal  = evalSimpleExpr(highExpr, pgold);
            if (highVal < lowVal) {
                var tmp = lowVal;
                lowVal  = highVal;
                highVal = tmp;
            }
            var diff = highVal - lowVal;
            var roll = diff <= 0 ? lowVal : (lowVal + Math.floor(Math.random() * (diff + 1)));
            return Math.max(0, roll);
        }

        return Math.max(0, evalSimpleExpr(token, pgold));
    }

    function evalExpToken(token) {
        token = (token || "").trim();
        if (!token) return 0;

        var mRange = token.match(/^\[\s*(.+?)\s-\s(.+?)\s*\]$/);
        if (mRange) {
            var lowExpr  = mRange[1].trim();
            var highExpr = mRange[2].trim();
            var lowVal   = evalSimpleExpr(lowExpr, 0);
            var highVal  = evalSimpleExpr(highExpr, 0);
            if (highVal < lowVal) {
                var tmp = lowVal;
                lowVal  = highVal;
                highVal = tmp;
            }
            var diff = highVal - lowVal;
            var roll = diff <= 0 ? lowVal : (lowVal + Math.floor(Math.random() * (diff + 1)));
            return Math.max(0, roll);
        }

        return Math.max(0, evalSimpleExpr(token, 0));
    }

    // -------------------------------------------------------------------------
    // Param maps
    // -------------------------------------------------------------------------
    var CORE_PARAM_MAP = {
        "hp": 0, "mhp": 0,
        "mp": 1, "mmp": 1,
        "atk": 2, "str": 2,
        "def": 3,
        "mat": 4, "int": 4,
        "mdf": 5,
        "agi": 6,
        "luk": 7
    };

    var X_PARAM_MAP = {
        "hit": 0,
        "eva": 1,
        "cri": 2,
        "cev": 3,
        "mev": 4,
        "mrf": 5,
        "cnt": 6,
        "hrg": 7,
        "mrg": 8,
        "trg": 9
    };

    var S_PARAM_MAP = {
        "tgr": 0,
        "grd": 1,
        "rec": 2,
        "pha": 3,
        "mcr": 4,
        "tcr": 5,
        "pdr": 6,
        "mdr": 7,
        "fdr": 8,
        "exr": 9
    };

    var _Game_Actor_xparam = Game_Actor.prototype.xparam;
    Game_Actor.prototype.xparam = function(xparamId) {
        var base = _Game_Actor_xparam.call(this, xparamId);
        if (this._tavernLootPlusXParams && this._tavernLootPlusXParams[xparamId]) {
            base += this._tavernLootPlusXParams[xparamId];
        }
        return base;
    };

    var _Game_Actor_sparam = Game_Actor.prototype.sparam;
    Game_Actor.prototype.sparam = function(sparamId) {
        var base = _Game_Actor_sparam.call(this, sparamId);
        if (this._tavernLootPlusSParams && this._tavernLootPlusSParams[sparamId]) {
            base += this._tavernLootPlusSParams[sparamId];
        }
        return base;
    };

    function ensureActorParamArrays(actor) {
        if (!actor._tavernLootPlusXParams) {
            actor._tavernLootPlusXParams = [];
            for (var i = 0; i < 10; i++) actor._tavernLootPlusXParams[i] = 0;
        }
        if (!actor._tavernLootPlusSParams) {
            actor._tavernLootPlusSParams = [];
            for (var j = 0; j < 10; j++) actor._tavernLootPlusSParams[j] = 0;
        }
    }

    // -------------------------------------------------------------------------
    // VAR / SWITCH parsing
    // -------------------------------------------------------------------------
    function applyVarExpression(varId, exprRaw) {
        varId = Number(varId);
        if (!varId || va