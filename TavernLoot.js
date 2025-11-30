/*:
 * @plugindesc v1.0 - TavernLoot: Loot system extension for TavernCore (events, tables, gold, EXP, params). @author Rick+LUCY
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
 * @param LootTables
 * @text Predefined Loot Tables
 * @type struct<LootTable>[]
 * @default []
 *
 * @param DebugMode
 * @text Debug Mode
 * @type boolean
 * @default false
 *
 * @help
 * ============================================================================
 * TavernLoot.js
 * ============================================================================
 * Requires: TavernCore.js
 *
 * Provides module "loot" to TavernCore:
 *
 *   TavernCore.exec("loot", "rollevent", interpreter);
 *   TavernCore.exec("loot", "rolltable", interpreter, ["GoblinCache"]);
 *
 * EVENT USAGE:
 *
 * <TavernLoot>
 * chance: 1/2
 * item: 5, 6
 *
 * chance: 1/5
 * weapon: 1
 *
 * gold: +100, [ +10 - +150 ]
 * exp: [ +10 - +40 ]
 *
 * param: hp +30, atk +3
 * param: hit +10%, eva -5%
 *
 * message: true
 * Cmessage: "You feel a strange pull..."
 * </TavernLoot>
 *
 * Then:
 *
 *   ? Script:
 *      TavernCore.exec("loot", "rollevent", this);
 *
 * Or:
 *
 *   ? Plugin Command:
 *      Tavern Loot RollEvent
 * ============================================================================
 */

 /*~struct~LootTable:
  * @param name
  * @text Table Name
  * @type text
  *
  * @param data
  * @text Loot Rules
  * @type note
  * @desc Lines of loot rules as if inside <TavernLoot>...</TavernLoot>.
  */

(function() {
    "use strict";

    if (!window.TavernCore) {
        console.error("TavernLoot requires TavernCore. Load TavernCore.js before TavernLoot.js.");
        return;
    }

    var PLUGIN_NAME = "TavernLoot";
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

    function tlLog() {
        if (!DEBUG_MODE) return;
        console.log.apply(console, arguments);
    }

    // -------------------------------------------------------------------------
    // Gold / EXP expression evaluation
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
    // Param maps & overrides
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
        if (this._tavernLootXParams && this._tavernLootXParams[xparamId]) {
            base += this._tavernLootXParams[xparamId];
        }
        return base;
    };

    var _Game_Actor_sparam = Game_Actor.prototype.sparam;
    Game_Actor.prototype.sparam = function(sparamId) {
        var base = _Game_Actor_sparam.call(this, sparamId);
        if (this._tavernLootSParams && this._tavernLootSParams[sparamId]) {
            base += this._tavernLootSParams[sparamId];
        }
        return base;
    };

    function ensureActorParamArrays(actor) {
        if (!actor._tavernLootXParams) {
            actor._tavernLootXParams = [];
            for (var i = 0; i < 10; i++) actor._tavernLootXParams[i] = 0;
        }
        if (!actor._tavernLootSParams) {
            actor._tavernLootSParams = [];
            for (var j = 0; j < 10; j++) actor._tavernLootSParams[j] = 0;
        }
    }

    // -------------------------------------------------------------------------
    // Loot module implementation
    // -------------------------------------------------------------------------
    var LootModule = {

        rollevent: function(interpreter, args) {
            if (!$gameSystem._tavernLootEnabled && $gameSystem._tavernLootEnabled !== undefined) {
                tlLog("TavernLoot disabled; rollevent ignored.");
                return;
            }
            if (!interpreter || !interpreter._list) {
                tlLog("TavernLoot: no interpreter._list; rollevent aborted.");
                return;
            }

            var commands = interpreter._list;
            var blocks = this.extractLootBlocks(commands);
            if (!blocks.length) {
                tlLog("TavernLoot: no <TavernLoot> blocks found.");
                return;
            }

            var agg = this.makeEmptyAggregate();
            for (var i = 0; i < blocks.length; i++) {
                var res = this.parseBlock(blocks[i]);
                this.mergeResult(agg, res);
            }
            this.applyAggregate(agg);
        },

        rolltable: function(interpreter, args) {
            if (!$gameSystem._tavernLootEnabled && $gameSystem._tavernLootEnabled !== undefined) {
                tlLog("TavernLoot disabled; rolltable ignored.");
                return;
            }
            var tableName = (args && args[0]) ? String(args[0]) : "";
            if (!tableName) return;

            var table = LootTables.find(function(t){return t.name === tableName;}) ||
                        LootTables.find(function(t){return t.name.toLowerCase() === tableName.toLowerCase();});
            if (!table) {
                tlLog("TavernLoot: table not found:", tableName);
                return;
            }

            var agg = this.makeEmptyAggregate();
            var res = this.parseBlock(table.lines);
            this.mergeResult(agg, res);
            this.applyAggregate(agg);
        },

        extractLootBlocks: function(commands) {
            var blocks = [];
            var current = null;

            for (var i = 0; i < commands.length; i++) {
                var cmd = commands[i];
                if (cmd.code === 108 || cmd.code === 408) {
                    var line = cmd.parameters[0];

                    var openMatch = line.match(/^<TavernLoot(?::\s*([^>]+))?>/i);
                    if (openMatch) {
                        if (current && current.length) blocks.push(current);
                        current = [];

                        var tableName = openMatch[1];
                        if (tableName) {
                            var table = LootTables.find(function(t){return t.name === tableName;}) ||
                                        LootTables.find(function(t){return t.name.toLowerCase() === tableName.toLowerCase();});
                            if (table) {
                                for (var k = 0; k < table.lines.length; k++) {
                                    current.push(table.lines[k]);
                                }
                            }
                        }
                        continue;
                    }

                    if (line.match(/^<\/TavernLoot>/i)) {
                        if (current) {
                            blocks.push(current);
                            current = null;
                        }
                        continue;
                    }

                    if (current) current.push(line);
                }
            }

            return blocks;
        },

        // =========================================================================
        // Inline text loot: <TavernLoot> ... </TavernLoot> from notes, etc.
        // =========================================================================

        // Usage example:
        //   TavernCore.exec("loot", "rolltext", null, [$dataEnemies[ID].note]);
        //
        // Works exactly like the normal TavernLoot syntax:
        //
        // <TavernLoot>
        // chance: 1/2
        // item: 1
        // gold: +50
        // </TavernLoot>
        //
        // Or pulling from a named table:
        //
        // <TavernLoot: GoblinCache>
        //   ... extra overrides if you want ...
        // </TavernLoot>
        rolltext: function(interpreter, args) {
            if ($gameSystem && $gameSystem._tavernLootEnabled === false) {
                tlLog("TavernLoot disabled; rolltext ignored.");
                return;
            }

            var text = (args && args[0]) ? String(args[0]) : "";
            if (!text) {
                tlLog("TavernLoot rolltext: empty text argument.");
                return;
            }

            var blocks = LootModule.extractLootBlocksFromText(text);
            if (!blocks.length) {
                tlLog("TavernLoot rolltext: no <TavernLoot> blocks found in text.");
                return;
            }

            var agg = LootModule.makeEmptyAggregate();
            for (var i = 0; i < blocks.length; i++) {
                var res = LootModule.parseBlock(blocks[i]);
                LootModule.mergeResult(agg, res);
            }
            LootModule.applyAggregate(agg);
        },

        // Extract <TavernLoot> blocks from a plain text string (e.g. enemy.note)
        // Behaves similarly to extractLootBlocks, but works on raw lines instead
        // of event command lists.
        //
        // Supports:
        //   <TavernLoot>
        //     ...inline rules...
        //   </TavernLoot>
        //
        // and also:
        //   <TavernLoot: TableName>
        //     ...extra rules...
        //   </TavernLoot>
        //
        // Where TableName matches one of the plugin-parameter LootTables.
        extractLootBlocksFromText: function(text) {
            var blocks = [];
            var current = null;

            if (!text) return blocks;

            var lines = text.split(/\r?\n/);

            for (var i = 0; i < lines.length; i++) {
                var line = lines[i];

                var openMatch = line.match(/^<TavernLoot(?::\s*([^>]+))?>/i);
                if (openMatch) {
                    if (current && current.length) {
                        blocks.push(current);
                    }
                    current = [];

                    var tableName = openMatch[1];
                    if (tableName) {
                        var table =
                            LootTables.find(function(t) { return t.name === tableName; }) ||
                            LootTables.find(function(t) { return t.name.toLowerCase() === tableName.toLowerCase(); });

                        if (table) {
                            for (var k = 0; k < table.lines.length; k++) {
                                current.push(table.lines[k]);
                            }
                        } else {
                            tlLog("TavernLoot text: table not found for <TavernLoot:", tableName, ">");
                        }
                    }
                    continue;
                }

                if (line.match(/^<\/TavernLoot>/i)) {
                    if (current) {
                        blocks.push(current);
                        current = null;
                    }
                    continue;
                }

                if (current) {
                    current.push(line);
                }
            }

            return blocks;
        },


        makeEmptyAggregate: function() {
            return {
                items: [],
                weapons: [],
                armors: [],
                gold: 0,
                exp: 0,
                params: {},
                showMessage: DEFAULT_MESSAGE_ENABLED,
                cmessage: null
            };
        },

        mergeResult: function(agg, res) {
            agg.items   = agg.items.concat(res.items);
            agg.weapons = agg.weapons.concat(res.weapons);
            agg.armors  = agg.armors.concat(res.armors);
            agg.gold   += res.gold;
            agg.exp    += res.exp;

            for (var k in res.params) {
                if (res.params.hasOwnProperty(k)) {
                    agg.params[k] = (agg.params[k] || 0) + res.params[k];
                }
            }

            if (res.message !== null && res.message !== undefined) {
                agg.showMessage = res.message;
            }
            if (res.cmessage) {
                agg.cmessage = res.cmessage;
            }
        },

        parseBlock: function(lines) {
            var result = {
                items: [],
                weapons: [],
                armors: [],
                gold: 0,
                exp: 0,
                params: {},
                message: null,
                cmessage: null
            };

            var currentChance = 1.0;

            var expanded = [];
            for (var i = 0; i < lines.length; i++) {
                var raw = lines[i];
                var mUse = raw.match(/^UseTable:\s*(.+)$/i);
                if (mUse) {
                    var tn = mUse[1].trim();
                    var tab = LootTables.find(function(t){return t.name === tn;}) ||
                              LootTables.find(function(t){return t.name.toLowerCase() === tn.toLowerCase();});
                    if (tab) {
                        for (var li = 0; li < tab.lines.length; li++) {
                            expanded.push(tab.lines[li]);
                        }
                    } else {
                        tlLog("UseTable: unknown table:", tn);
                    }
                } else {
                    expanded.push(raw);
                }
            }

            for (var j = 0; j < expanded.length; j++) {
                var line = expanded[j].trim();
                if (!line) continue;

                var mChance = line.match(/^chance:\s*(.+)$/i);
                if (mChance) {
                    var cstr = mChance[1].trim();
                    var cm = cstr.match(/^(\d+)\s*\/\s*(\d+)$/);
                    if (cm) {
                        var num = Number(cm[1] || 0);
                        var den = Number(cm[2] || 1);
                        currentChance = den > 0 ? num / den : 1.0;
                    } else {
                        var val = parseFloat(cstr);
                        currentChance = isNaN(val) ? 1.0 : val;
                    }
                    continue;
                }

                var mMsg = line.match(/^message:\s*(true|false)$/i);
                if (mMsg) {
                    result.message = (mMsg[1].toLowerCase() === "true");
                    continue;
                }

                var mC = line.match(/^Cmessage:\s*"(.*)"$/i);
                if (mC) {
                    result.cmessage = mC[1];
                    continue;
                }

                var mItem = line.match(/^item:\s*(.+)$/i);
                if (mItem) {
                    var itemList = mItem[1].split(",").map(function(s){return s.trim();}).filter(Boolean);
                    itemList.forEach(function(tok){
                        var im = tok.match(/^(\d+)(?:x(\d+))?$/i);
                        if (!im) return;
                        if (Math.random() <= currentChance) {
                            var id  = Number(im[1]);
                            var qty = im[2] ? Number(im[2]) : 1;
                            if (id > 0 && qty > 0) result.items.push({id:id, qty:qty});
                        }
                    });
                    continue;
                }

                var mWpn = line.match(/^weapon:\s*(.+)$/i);
                if (mWpn) {
                    var wList = mWpn[1].split(",").map(function(s){return s.trim();}).filter(Boolean);
                    wList.forEach(function(tok){
                        var wm = tok.match(/^(\d+)(?:x(\d+))?$/i);
                        if (!wm) return;
                        if (Math.random() <= currentChance) {
                            var id  = Number(wm[1]);
                            var qty = wm[2] ? Number(wm[2]) : 1;
                            if (id > 0 && qty > 0) result.weapons.push({id:id, qty:qty});
                        }
                    });
                    continue;
                }

                var mArm = line.match(/^armor:\s*(.+)$/i);
                if (mArm) {
                    var aList = mArm[1].split(",").map(function(s){return s.trim();}).filter(Boolean);
                    aList.forEach(function(tok){
                        var am = tok.match(/^(\d+)(?:x(\d+))?$/i);
                        if (!am) return;
                        if (Math.random() <= currentChance) {
                            var id  = Number(am[1]);
                            var qty = am[2] ? Number(am[2]) : 1;
                            if (id > 0 && qty > 0) result.armors.push({id:id, qty:qty});
                        }
                    });
                    continue;
                }

                var mGold = line.match(/^gold:\s*(.+)$/i);
                if (mGold) {
                    if (Math.random() <= currentChance) {
                        var tokens = mGold[1].split(",").map(function(s){return s.trim();}).filter(Boolean);
                        var pg = $gameParty.gold();
                        tokens.forEach(function(tok){
                            result.gold += evalGoldToken(tok, pg);
                        });
                    }
                    continue;
                }

                var mExp = line.match(/^exp:\s*(.+)$/i);
                if (mExp) {
                    if (Math.random() <= currentChance) {
                        var eTokens = mExp[1].split(",").map(function(s){return s.trim();}).filter(Boolean);
                        eTokens.forEach(function(tok){
                            result.exp += evalExpToken(tok);
                        });
                    }
                    continue;
                }

                var mParam = line.match(/^param:\s*(.+)$/i);
                if (mParam) {
                    if (Math.random() <= currentChance) {
                        var segs = mParam[1].split(",").map(function(s){return s.trim();}).filter(Boolean);
                        segs.forEach(function(seg){
                            var parts = seg.split(/\s+/);
                            if (parts.length < 2) return;
                            var key = parts[0].toLowerCase();
                            var valStr = parts[1];

                            var perc = valStr.match(/^([+\-])(\d+)\%$/);
                            var flat = valStr.match(/^([+\-])(\d+)$/);

                            var delta = 0;
                            if (perc) {
                                var sign = perc[1] === "+" ? 1 : -1;
                                var num  = Number(perc[2]);
                                delta = sign * (num / 100);
                            } else if (flat) {
                                var fs = flat[1] === "+" ? 1 : -1;
                                var fv = Number(flat[2]);
                                delta = fs * fv;
                            } else {
                                return;
                            }

                            result.params[key] = (result.params[key] || 0) + delta;
                        });
                    }
                    continue;
                }

                tlLog("Unrecognized TavernLoot line:", line);
            }

            return result;
        },

        applyAggregate: function(agg) {
            var any = false;

            agg.items.forEach(function(entry){
                var data = $dataItems[entry.id];
                if (data) {
                    $gameParty.gainItem(data, entry.qty);
                    any = true;
                }
            });

            agg.weapons.forEach(function(entry){
                var data = $dataWeapons[entry.id];
                if (data) {
                    $gameParty.gainItem(data, entry.qty);
                    any = true;
                }
            });

            agg.armors.forEach(function(entry){
                var data = $dataArmors[entry.id];
                if (data) {
                    $gameParty.gainItem(data, entry.qty);
                    any = true;
                }
            });

            if (agg.gold > 0) {
                $gameParty.gainGold(agg.gold);
                any = true;
            }

            if (agg.exp > 0) {
                $gameParty.members().forEach(function(actor){
                    actor.gainExp(agg.exp);
                });
                any = true;
            }

            if (Object.keys(agg.params).length > 0) {
                var members = $gameParty.members();
                for (var key in agg.params) {
                    if (!agg.params.hasOwnProperty(key)) continue;
                    var v = agg.params[key];
                    if (v === 0) continue;

                    var lower = key.toLowerCase();
                    if (CORE_PARAM_MAP.hasOwnProperty(lower)) {
                        var pid = CORE_PARAM_MAP[lower];
                        members.forEach(function(actor){
                            actor.addParam(pid, Math.round(v));
                        });
                    } else if (X_PARAM_MAP.hasOwnProperty(lower)) {
                        var xid = X_PARAM_MAP[lower];
                        members.forEach(function(actor){
                            ensureActorParamArrays(actor);
                            actor._tavernLootXParams[xid] += v;
                        });
                    } else if (S_PARAM_MAP.hasOwnProperty(lower)) {
                        var sid = S_PARAM_MAP[lower];
                        members.forEach(function(actor){
                            ensureActorParamArrays(actor);
                            actor._tavernLootSParams[sid] += v;
                        });
                    } else {
                        tlLog("Unknown param key in TavernLoot:", key);
                    }
                }
                any = true;
            }

            if (!any && DEFAULT_PLAY_NO_LOOT_SE && NO_LOOT_SE_NAME) {
                AudioManager.playSe({
                    name: NO_LOOT_SE_NAME,
                    volume: 90,
                    pitch: 100,
                    pan: 0
                });
            }

            if (agg.cmessage) {
                $gameMessage.add(agg.cmessage);
                return;
            }

            if (!agg.showMessage) return;

            if (!any) {
                if (DEFAULT_SHOW_NO_LOOT_MESSAGE) {
                    $gameMessage.add(NO_LOOT_MESSAGE_TEXT);
                }
                return;
            }

            $gameMessage.add("You found:");

            if (agg.gold > 0) {
                $gameMessage.add(agg.gold + " G");
            }
            if (agg.exp > 0) {
                $gameMessage.add(agg.exp + " EXP");
            }

            agg.items.forEach(function(e){
                var d = $dataItems[e.id];
                if (d) $gameMessage.add(d.name + " x" + e.qty);
            });
            agg.weapons.forEach(function(e){
                var d = $dataWeapons[e.id];
                if (d) $gameMessage.add(d.name + " x" + e.qty);
            });
            agg.armors.forEach(function(e){
                var d = $dataArmors[e.id];
                if (d) $gameMessage.add(d.name + " x" + e.qty);
            });

            for (var pk in agg.params) {
                if (!agg.params.hasOwnProperty(pk)) continue;
                var val = agg.params[pk];
                if (val === 0) continue;
                var disp;
                if (Math.abs(val) > 0 && Math.abs(val) < 1) {
                    disp = (val * 100).toFixed(0) + "%";
                } else {
                    disp = (val >= 0 ? "+" : "") + val;
                }
                $gameMessage.add(pk.toUpperCase() + " " + disp);
            }
        }
    };

    // Register with TavernCore as module "loot"
    TavernCore.register("loot", LootModule);

})();
