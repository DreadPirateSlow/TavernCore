//=============================================================================
// TavernQuest.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.1 Contract / Quest system with Notice Board, Active Contracts, Turn-In scenes, and multi-map support. 
 * @author Rick + LUCY
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 *
 * @param ContractItemId
 * @text Contract Slip Item
 * @type item
 * @default 0
 * @desc Optional: item given when accepting a quest from the board. Purely cosmetic unless you wire a common event.
 *
 * @param BoardMaxOffers
 * @text Board Offer Count
 * @type number
 * @min 1
 * @max 12
 * @default 6
 * @desc How many contracts are shown on the Notice Board at a time.
 *
 * @param BoardDefaultIcon
 * @text Board Default Icon Index
 * @type number
 * @min 0
 * @default 16
 * @desc Icon index used for notice-board buttons (if no specific icon is defined).
 *
 * @param BoardTitle
 * @text Board Title Text
 * @type string
 * @default Tavern Notice Board
 *
 * @param QuestDefinitions
 * @text Quest Templates
 * @type struct<TQQuest>[]
 * @default []
 * @desc Definitions for all quest/contract templates.
 *
 * @help
 * ============================================================================
 * TavernQuest.js
 * v1.1 - multi-map support
 * ============================================================================
 * Contract system with:
 *   - Notice Board (Scene_TavernQuestBoard)
 *   - Active Contracts list (Scene_TavernQuestActive)
 *   - Turn-In scene (Scene_TavernQuestTurnIn)
 *
 * Each quest template now supports:
 *   - MapId   (single map, legacy)
 *   - MapIds  (comma-separated multi-map list)
 *
 * If MapIds is filled, it is used.
 * If only MapId is filled, it is converted to [MapId].
 *
 * Quest instances store:
 *   inst.mapIds : number[]
 *   inst.mapId  : first map in mapIds (for legacy compatibility).
 *
 * Quest instances are stored in:
 *   $gameSystem._tavernQuests = { nextUid, instances }
 *
 * Plugin Commands:
 *   TavernQuest OpenBoard
 *   TavernQuest OpenActive
 *   TavernQuest OpenTurnIn
 *   TavernQuest Accept <templateId>
 *   TavernQuest DebugList
 *
 * Optional TavernCore integration under module name "quest".
 */

/*~struct~TQQuest:
 * @param Id
 * @text Template ID
 * @type number
 * @min 1
 * @default 1
 *
 * @param Name
 * @text Name
 * @type string
 * @default Contract
 *
 * @param Tier
 * @text Tier
 * @type number
 * @min 1
 * @default 1
 *
 * @param Type
 * @text Types
 * @type string
 * @default hunt
 * @desc Comma-separated types: hunt,gather,locate,...
 *
 * @param MapId
 * @text Map ID (Single)
 * @type number
 * @min 0
 * @default 0
 * @desc Legacy single map. If MapIds is empty, this will be used.
 *
 * @param MapIds
 * @text Map IDs (Multiple)
 * @type string
 * @default 
 * @desc Comma-separated list of map IDs where this contract is valid. If set, overrides Map ID.
 *
 * @param HuntGet
 * @text Hunt Targets (Enemies)
 * @type string
 * @default 
 * @desc Syntax: "1x4,2[1-3]" etc. Uses enemy database IDs.
 *
 * @param ItemsGet
 * @text Items to Gather
 * @type string
 * @default 
 * @desc Syntax: "1x4,2[1-3]" for item IDs and counts.
 *
 * @param ItemRec
 * @text Item Rewards
 * @type string
 * @default 
 * @desc Syntax: "1x2,3[1-5]" for item IDs and reward counts.
 *
 * @param WeaponGet
 * @text Weapons to Gather
 * @type string
 * @default 
 *
 * @param WeaponRec
 * @text Weapon Rewards
 * @type string
 * @default 
 *
 * @param ArmorGet
 * @text Armor to Gather
 * @type string
 * @default 
 *
 * @param ArmorRec
 * @text Armor Rewards
 * @type string
 * @default 
 *
 * @param ParamRec
 * @text Param Rewards (gold/exp)
 * @type note
 * @default ""
 * @desc Lines like "gold: 50-100" or "exp: 20".
 */

var Imported = Imported || {};
Imported.TavernQuest = true;

var TavernQuest = TavernQuest || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernQuest";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var DEBUG = String(params["DebugLogging"] || "false") === "true";
  var CONTRACT_ITEM_ID = Number(params["ContractItemId"] || 0) || 0;
  var BOARD_MAX_OFFERS = Number(params["BoardMaxOffers"] || 6) || 6;
  var BOARD_ICON = Number(params["BoardDefaultIcon"] || 16) || 16;
  var BOARD_TITLE = String(params["BoardTitle"] || "Tavern Notice Board");

  var questDefsRaw = JSON.parse(params["QuestDefinitions"] || "[]");

  function log() {
    if (!DEBUG) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernQuest]");
    console.log.apply(console, args);
  }

  // Small local helper so we never touch Scene.calcWindowHeight again.
  function headerHeight(lines) {
    lines = lines || 1;
    if (window.TavernUI && typeof TavernUI.fittingHeight === "function") {
      return TavernUI.fittingHeight(lines);
    }
    var base = Window_Base.prototype;
    var lh = 36;
    var pad = 18;
    if (typeof base.lineHeight === "function") {
      lh = base.lineHeight.call(base);
    }
    if (typeof base.standardPadding === "function") {
      pad = base.standardPadding.call(base);
    }
    return lh * lines + pad * 2;
  }

  //-------------------------------------------------------------------------
  // Template parsing
  //-------------------------------------------------------------------------

  TavernQuest._templates = {};

  function parseRangeSegment(seg) {
    seg = seg.trim();
    if (!seg) return null;
    var idMatch = seg.match(/^(\d+)(.*)$/);
    if (!idMatch) return null;
    var id = Number(idMatch[1]);
    var rest = idMatch[2].trim();

    var min = 1;
    var max = 1;

    if (!rest) {
      min = max = 1;
    } else if (rest.match(/^x(\d+)$/i)) {
      var m = rest.match(/^x(\d+)$/i);
      min = max = Number(m[1]);
    } else if (rest.match(/^\[(\d+)\s*-\s*(\d+)\]$/)) {
      var r = rest.match(/^\[(\d+)\s*-\s*(\d+)\]$/);
      min = Number(r[1]);
      max = Number(r[2]);
      if (max < min) {
        var tmp = min; min = max; max = tmp;
      }
    } else {
      var r2 = rest.match(/^(\d+)\s*-\s*(\d+)$/);
      if (r2) {
        min = Number(r2[1]);
        max = Number(r2[2]);
        if (max < min) {
          var tmp2 = min; min = max; max = tmp2;
        }
      } else {
        min = max = 1;
      }
    }

    return { id: id, min: min, max: max };
  }

  function parseMultiRequirement(str) {
    var result = [];
    if (!str) return result;
    str = String(str);
    if (!str.trim()) return result;
    var parts = str.split(",");
    for (var i = 0; i < parts.length; i++) {
      var seg = parseRangeSegment(parts[i]);
      if (seg) result.push(seg);
    }
    return result;
  }

  function parseIdList(str) {
    var result = [];
    if (!str) return result;
    str = String(str);
    if (!str.trim()) return result;
    var parts = str.split(",");
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i].trim();
      if (!s) continue;
      var n = Number(s);
      if (n && !isNaN(n)) result.push(n);
    }
    return result;
  }

  function randIntRange(min, max) {
    min = Math.floor(min);
    max = Math.floor(max);
    if (max < min) {
      var tmp = min;
      min = max;
      max = tmp;
    }
    return min + Math.floor(Math.random() * (max - min + 1));
  }

  function parseParamRec(note) {
    var gold = null;
    var exp  = null;

    if (!note) return { gold: null, exp: null };

    var lines = String(note).split("\n");
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === "#") continue;
      var m = line.match(/^(\w+)\s*:\s*(.+)$/i);
      if (!m) continue;
      var key = m[1].toLowerCase();
      var expr = m[2].trim();

      function parseMinMax(expr) {
        expr = expr.replace(/[\[\]]/g, "");
        var parts = expr.split("-");
        if (parts.length === 1) {
          var v = Number(parts[0]);
          if (isNaN(v)) return null;
          return { min: v, max: v };
        } else if (parts.length === 2) {
          var a = Number(parts[0]);
          var b = Number(parts[1]);
          if (isNaN(a) || isNaN(b)) return null;
          if (b < a) { var t = a; a = b; b = t; }
          return { min: a, max: b };
        }
        return null;
      }

      if (key === "gold") {
        var g = parseMinMax(expr);
        if (g) gold = g;
      } else if (key === "exp") {
        var e = parseMinMax(expr);
        if (e) exp = e;
      }
    }

    return { gold: gold, exp: exp };
  }

  for (var i = 0; i < questDefsRaw.length; i++) {
    var obj = JSON.parse(questDefsRaw[i]);
    var id  = Number(obj.Id || 0);
    if (!id) continue;

    var tmpl = {};
    tmpl.id           = id;
    tmpl.name         = String(obj.Name || "Contract");
    tmpl.tier         = Number(obj.Tier || 1);
    tmpl.typeString   = String(obj.Type || "");
    tmpl.types        = tmpl.typeString.split(",").map(function(t){return t.trim().toLowerCase();}).filter(Boolean);

    // Map support
    tmpl.mapId        = Number(obj.MapId || 0) || 0;                 // legacy single
    tmpl.mapIdsRaw    = String(obj.MapIds || "");                    // new multi
    tmpl.mapIds       = parseIdList(tmpl.mapIdsRaw);

    if (tmpl.mapId && tmpl.mapIds.length === 0) {
      tmpl.mapIds.push(tmpl.mapId); // promote single to list
    }

    tmpl.huntReqRaw   = String(obj.HuntGet || "");
    tmpl.itemGetRaw   = String(obj.ItemsGet || "");
    tmpl.itemRecRaw   = String(obj.ItemRec || "");
    tmpl.weapGetRaw   = String(obj.WeaponGet || "");
    tmpl.weapRecRaw   = String(obj.WeaponRec || "");
    tmpl.armorGetRaw  = String(obj.ArmorGet || "");
    tmpl.armorRecRaw  = String(obj.ArmorRec || "");
    tmpl.paramRecRaw  = String(obj.ParamRec || "");

    tmpl.huntReqDefs  = parseMultiRequirement(tmpl.huntReqRaw);
    tmpl.itemGetDefs  = parseMultiRequirement(tmpl.itemGetRaw);
    tmpl.itemRecDefs  = parseMultiRequirement(tmpl.itemRecRaw);
    tmpl.weapGetDefs  = parseMultiRequirement(tmpl.weapGetRaw);
    tmpl.weapRecDefs  = parseMultiRequirement(tmpl.weapRecRaw);
    tmpl.armorGetDefs = parseMultiRequirement(tmpl.armorGetRaw);
    tmpl.armorRecDefs = parseMultiRequirement(tmpl.armorRecRaw);
    tmpl.paramReward  = parseParamRec(tmpl.paramRecRaw);

    TavernQuest._templates[id] = tmpl;
  }

  //-------------------------------------------------------------------------
  // Core data API on $gameSystem
  //-------------------------------------------------------------------------

  function tqData() {
    if (!$gameSystem._tavernQuests) {
      $gameSystem._tavernQuests = {
        nextUid: 1,
        instances: {}
      };
    }
    return $gameSystem._tavernQuests;
  }

  TavernQuest.templates = function() {
    return this._templates;
  };

  TavernQuest.getTemplate = function(id) {
    return this._templates[id] || null;
  };

  TavernQuest.newInstanceFromTemplate = function(tmplId) {
    var tmpl = this.getTemplate(tmplId);
    if (!tmpl) return null;
    var data = tqData();

    var uid = data.nextUid++;
    var inst = {};
    inst.uid      = uid;
    inst.template = tmplId;
    inst.name     = tmpl.name;
    inst.tier     = tmpl.tier;
    inst.types    = tmpl.types.slice(0);

    // Multi-map: full list, plus legacy single
    inst.mapIds   = tmpl.mapIds ? tmpl.mapIds.slice(0) : [];
    inst.mapId    = inst.mapIds.length > 0 ? inst.mapIds[0] : 0;

    inst.state    = "active";

    inst.hunt = [];
    for (var i = 0; i < tmpl.huntReqDefs.length; i++) {
      var d = tmpl.huntReqDefs[i];
      var cnt = randIntRange(d.min, d.max);
      inst.hunt.push({
        enemyId: d.id,
        required: cnt,
        current: 0
      });
    }

    function convertReqList(defs) {
      var arr = [];
      if (!defs || !defs.length) return arr;
      for (var i = 0; i < defs.length; i++) {
        var d = defs[i];
        var cnt = randIntRange(d.min, d.max);
        arr.push({
          id: d.id,
          required: cnt
        });
      }
      return arr;
    }

    function convertRecList(defs) {
      var arr = [];
      if (!defs || !defs.length) return arr;
      for (var i = 0; i < defs.length; i++) {
        var d = defs[i];
        var cnt = randIntRange(d.min, d.max);
        arr.push({
          id: d.id,
          amount: cnt
        });
      }
      return arr;
    }

    inst.itemsGet  = convertReqList(tmpl.itemGetDefs);
    inst.itemsRec  = convertRecList(tmpl.itemRecDefs);
    inst.weapGet   = convertReqList(tmpl.weapGetDefs);
    inst.weapRec   = convertRecList(tmpl.weapRecDefs);
    inst.armorGet  = convertReqList(tmpl.armorGetDefs);
    inst.armorRec  = convertRecList(tmpl.armorRecDefs);

    inst.paramReward = {
      gold: tmpl.paramReward.gold ? { min: tmpl.paramReward.gold.min, max: tmpl.paramReward.gold.max } : null,
      exp:  tmpl.paramReward.exp  ? { min: tmpl.paramReward.exp.min,   max: tmpl.paramReward.exp.max } : null
    };

    data.instances[uid] = inst;
    log("Created quest instance", uid, "from template", tmplId);
    return inst;
  };

  TavernQuest.getInstance = function(uid) {
    var data = tqData();
    return data.instances[uid] || null;
  };

  TavernQuest.instances = function() {
    var data = tqData();
    return data.instances;
  };

  TavernQuest.activeInstances = function() {
    var all = this.instances();
    var arr = [];
    for (var k in all) {
      if (!all.hasOwnProperty(k)) continue;
      var inst = all[k];
      if (inst.state === "active") arr.push(inst);
    }
    arr.sort(function(a, b) {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.name < b.name) return -1;
      if (a.name > b.name) return 1;
      return a.uid - b.uid;
    });
    return arr;
  };

  TavernQuest.turnedinInstances = function() {
    var all = this.instances();
    var arr = [];
    for (var k in all) {
      if (!all.hasOwnProperty(k)) continue;
      var inst = all[k];
      if (inst.state === "turnedIn") arr.push(inst);
    }
    return arr;
  };

  //-------------------------------------------------------------------------
  // Completion checks
  //-------------------------------------------------------------------------

  TavernQuest.isHuntComplete = function(inst) {
    if (!inst.hunt || inst.hunt.length === 0) return true;
    for (var i = 0; i < inst.hunt.length; i++) {
      var h = inst.hunt[i];
      if (h.current < h.required) return false;
    }
    return true;
  };

  TavernQuest.isGatherComplete = function(inst) {
    var p = $gameParty;

    function haveItems(reqArr, getter) {
      for (var i = 0; i < reqArr.length; i++) {
        var r = reqArr[i];
        var obj = getter(r.id);
        if (!obj) return false;
        if (p.numItems(obj) < r.required) return false;
      }
      return true;
    }

    var a = true;

    if (inst.itemsGet && inst.itemsGet.length > 0) {
      a = a && haveItems(inst.itemsGet, function(id){ return $dataItems[id]; });
    }
    if (inst.weapGet && inst.weapGet.length > 0) {
      a = a && haveItems(inst.weapGet, function(id){ return $dataWeapons[id]; });
    }
    if (inst.armorGet && inst.armorGet.length > 0) {
      a = a && haveItems(inst.armorGet, function(id){ return $dataArmors[id]; });
    }

    return a;
  };

  TavernQuest.isComplete = function(inst) {
    if (!inst) return false;

    var hasHunt = inst.hunt && inst.hunt.length > 0;
    var hasGather = (inst.itemsGet && inst.itemsGet.length > 0) ||
                    (inst.weapGet && inst.weapGet.length > 0) ||
                    (inst.armorGet && inst.armorGet.length > 0);

    var ok = true;
    if (hasHunt)   ok = ok && this.isHuntComplete(inst);
    if (hasGather) ok = ok && this.isGatherComplete(inst);

    return ok;
  };

  TavernQuest.completableInstances = function() {
    var act = this.activeInstances();
    var res = [];
    for (var i = 0; i < act.length; i++) {
      if (this.isComplete(act[i])) res.push(act[i]);
    }
    return res;
  };

  //-------------------------------------------------------------------------
  // Progress updates for hunts
  //-------------------------------------------------------------------------

  TavernQuest.onEnemyDefeated = function(enemyId) {
    enemyId = Number(enemyId);
    if (!enemyId) return;
    var act = this.activeInstances();
    for (var i = 0; i < act.length; i++) {
      var inst = act[i];
      if (!inst.hunt) continue;
      for (var j = 0; j < inst.hunt.length; j++) {
        var h = inst.hunt[j];
        if (h.enemyId === enemyId && h.current < h.required) {
          h.current++;
          log("Quest", inst.uid, "hunt progress", h.current + "/" + h.required, "for enemy", enemyId);
        }
      }
    }
  };

  //-------------------------------------------------------------------------
  // Rewards
  //-------------------------------------------------------------------------

  TavernQuest.applyRewards = function(inst) {
    if (!inst) return;
    var p = $gameParty;

    if (inst.paramReward && inst.paramReward.gold) {
      var g = inst.paramReward.gold;
      var goldGain = randIntRange(g.min, g.max);
      p.gainGold(goldGain);
      log("Quest", inst.uid, "reward gold", goldGain);
    }
    if (inst.paramReward && inst.paramReward.exp) {
      var e = inst.paramReward.exp;
      var expGain = randIntRange(e.min, e.max);
      var members = p.members();
      for (var i = 0; i < members.length; i++) {
        members[i].gainExp(expGain);
      }
      log("Quest", inst.uid, "reward exp", expGain);
    }

    function giveRecList(list, getter) {
      if (!list || !list.length) return;
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        var obj = getter(r.id);
        if (!obj) continue;
        p.gainItem(obj, r.amount);
      }
    }

    if (inst.itemsRec && inst.itemsRec.length > 0) {
      giveRecList(inst.itemsRec, function(id){ return $dataItems[id]; });
    }
    if (inst.weapRec && inst.weapRec.length > 0) {
      giveRecList(inst.weapRec, function(id){ return $dataWeapons[id]; });
    }
    if (inst.armorRec && inst.armorRec.length > 0) {
      giveRecList(inst.armorRec, function(id){ return $dataArmors[id]; });
    }
  };

  TavernQuest.turnIn = function(uid) {
    var inst = this.getInstance(uid);
    if (!inst) return false;
    if (inst.state !== "active") return false;
    if (!this.isComplete(inst)) return false;

    this.applyRewards(inst);
    inst.state = "turnedIn";
    log("Quest", uid, "turned in.");
    return true;
  };

  //-------------------------------------------------------------------------
  // Display helpers
  //-------------------------------------------------------------------------

  TavernQuest.makeShortTypeString = function(instOrTmpl) {
    var types = instOrTmpl.types || instOrTmpl.tmplTypes || [];
    if (!types || types.length === 0) return "";
    return types.join(", ");
  };

  TavernQuest.huntSummary = function(inst) {
    if (!inst.hunt || inst.hunt.length === 0) return "";
    var parts = [];
    for (var i = 0; i < inst.hunt.length; i++) {
      var h = inst.hunt[i];
      var enemy = $dataEnemies[h.enemyId];
      var name = enemy ? enemy.name : ("Enemy " + h.enemyId);
      parts.push(name + " " + h.current + "/" + h.required);
    }
    return parts.join(", ");
  };

  TavernQuest.gatherSummary = function(inst) {
    var parts = [];
    function addReq(list, getter) {
      if (!list || !list.length) return;
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        var obj = getter(r.id);
        if (!obj) continue;
        var have = $gameParty.numItems(obj);
        parts.push(obj.name + " " + have + "/" + r.required);
      }
    }
    if (inst.itemsGet && inst.itemsGet.length > 0) {
      addReq(inst.itemsGet, function(id){ return $dataItems[id]; });
    }
    if (inst.weapGet && inst.weapGet.length > 0) {
      addReq(inst.weapGet, function(id){ return $dataWeapons[id]; });
    }
    if (inst.armorGet && inst.armorGet.length > 0) {
      addReq(inst.armorGet, function(id){ return $dataArmors[id]; });
    }
    return parts.join(", ");
  };

  TavernQuest.mapName = function(mapId) {
    mapId = Number(mapId || 0);
    if (!mapId) return "";
    if (!$dataMapInfos || !$dataMapInfos[mapId]) return "";
    return $dataMapInfos[mapId].name;
  };

  //-------------------------------------------------------------------------
  // Scene: Notice Board
  //-------------------------------------------------------------------------

  function Scene_TavernQuestBoard() {
    this.initialize.apply(this, arguments);
  }
  Scene_TavernQuestBoard.prototype = Object.create(Scene_MenuBase.prototype);
  Scene_TavernQuestBoard.prototype.constructor = Scene_TavernQuestBoard;

  Scene_TavernQuestBoard.prototype.initialize = function() {
    Scene_MenuBase.prototype.initialize.call(this);
  };

  Scene_TavernQuestBoard.prototype.create = function() {
    Scene_MenuBase.prototype.create.call(this);
    this.createHeaderWindow();
    this.createBoardWindow();
    this.createDetailWindow();
    this.refreshOffers();
  };

  Scene_TavernQuestBoard.prototype.createHeaderWindow = function() {
    var wx = 0;
    var wy = 0;
    var ww = Graphics.boxWidth;
    var wh = headerHeight(1);
    this._headerWindow = new Window_Base(wx, wy, ww, wh);
    this._headerWindow.drawText(BOARD_TITLE, 0, 0, ww, "center");
    this.addWindow(this._headerWindow);
  };

  Scene_TavernQuestBoard.prototype.createBoardWindow = function() {
    var wx = 0;
    var wy = this._headerWindow.height;
    var ww = Math.floor(Graphics.boxWidth * 0.4);
    var wh = Graphics.boxHeight - wy;
    this._boardWindow = new Window_TavernQuestBoard(wx, wy, ww, wh);
    this._boardWindow.setHandler("ok",     this.onBoardOk.bind(this));
    this._boardWindow.setHandler("cancel", this.popScene.bind(this));
    this._boardWindow.setHandler("pagedown", this.nextCategory && this.nextCategory.bind(this));
    this._boardWindow.setHandler("pageup",   this.prevCategory && this.prevCategory.bind(this));
    this._boardWindow.setHandler("cursorMove", this.onBoardCursorMove.bind(this));
    this.addWindow(this._boardWindow);
  };

  Scene_TavernQuestBoard.prototype.createDetailWindow = function() {
    var wx = this._boardWindow.width;
    var wy = this._headerWindow.height;
    var ww = Graphics.boxWidth - wx;
    var wh = Graphics.boxHeight - wy;
    this._detailWindow = new Window_TavernQuestDetails(wx, wy, ww, wh);
    this.addWindow(this._detailWindow);
    this._boardWindow.setDetailWindow(this._detailWindow);
  };

  Scene_TavernQuestBoard.prototype.refreshOffers = function() {
    var ids = Object.keys(TavernQuest.templates()).map(function(k){return Number(k);});
    if (ids.length === 0) {
      this._boardWindow.setOffers([]);
      return;
    }
    var offers = [];
    for (var i = 0; i < BOARD_MAX_OFFERS; i++) {
      var tmplId = ids[Math.floor(Math.random() * ids.length)];
      var tmpl = TavernQuest.getTemplate(tmplId);
      if (!tmpl) continue;
      offers.push({
        templateId: tmplId,
        name: tmpl.name,
        tier: tmpl.tier,
        types: tmpl.types.slice(0),
        mapIds: tmpl.mapIds ? tmpl.mapIds.slice(0) : [],
        goldRange: tmpl.paramReward.gold ? {
          min: tmpl.paramReward.gold.min,
          max: tmpl.paramReward.gold.max
        } : null
      });
    }
    this._boardWindow.setOffers(offers);
    this._boardWindow.select(0);
    this._boardWindow.activate();
  };

  Scene_TavernQuestBoard.prototype.onBoardCursorMove = function() {};

  Scene_TavernQuestBoard.prototype.onBoardOk = function() {
    var offer = this._boardWindow.currentOffer();
    if (!offer) {
      this._boardWindow.activate();
      return;
    }
    TavernQuest.newInstanceFromTemplate(offer.templateId);
    if (CONTRACT_ITEM_ID > 0) {
      var item = $dataItems[CONTRACT_ITEM_ID];
      if (item) $gameParty.gainItem(item, 1);
    }
    this._boardWindow.removeCurrentOffer();
  };

  function Window_TavernQuestBoard() {
    this.initialize.apply(this, arguments);
  }
  Window_TavernQuestBoard.prototype = Object.create(Window_Selectable.prototype);
  Window_TavernQuestBoard.prototype.constructor = Window_TavernQuestBoard;

  Window_TavernQuestBoard.prototype.initialize = function(x, y, w, h) {
    this._offers = [];
    this._detailWindow = null;
    Window_Selectable.prototype.initialize.call(this, x, y, w, h);
    this._handlers["cursorMove"] = null;
    this.refresh();
  };

  Window_TavernQuestBoard.prototype.setOffers = function(offers) {
    this._offers = offers || [];
    this.refresh();
  };

  Window_TavernQuestBoard.prototype.maxItems = function() {
    return this._offers ? this._offers.length : 0;
  };

  Window_TavernQuestBoard.prototype.setDetailWindow = function(win) {
    this._detailWindow = win;
  };

  Window_TavernQuestBoard.prototype.currentOffer = function() {
    var idx = this.index();
    if (idx < 0 || idx >= this._offers.length) return null;
    return this._offers[idx];
  };

  Window_TavernQuestBoard.prototype.removeCurrentOffer = function() {
    var idx = this.index();
    if (idx < 0 || idx >= this._offers.length) return;
    this._offers.splice(idx, 1);
    if (this.index() >= this._offers.length) {
      this.select(this._offers.length - 1);
    }
    this.refresh();
    this.activate();
  };

  Window_TavernQuestBoard.prototype.refresh = function() {
    this.createContents();
    this.drawAllItems();
    this.updateDetail();
  };

  Window_TavernQuestBoard.prototype.itemHeight = function() {
    return this.lineHeight() * 2;
  };

  Window_TavernQuestBoard.prototype.drawItem = function(index) {
    var rect = this.itemRect(index);
    var offer = this._offers[index];
    if (!offer) return;
    var x = rect.x + this.textPadding();
    var y = rect.y + 4;
    this.drawIcon(BOARD_ICON, x, y);
    var textX = x + Window_Base._iconWidth + 4;
    var nameWidth = rect.width - (textX - rect.x) - this.textPadding();
    this.drawText(offer.name, textX, y, nameWidth);
    var tierText = "Tier " + offer.tier;
    this.changeTextColor(this.textColor(2));
    this.drawText(tierText, textX, y + this.lineHeight(), nameWidth);
    this.resetTextColor();
  };

  Window_TavernQuestBoard.prototype.update = function() {
    Window_Selectable.prototype.update.call(this);
    this.updateDetail();
  };

  Window_TavernQuestBoard.prototype.updateDetail = function() {
    if (!this._detailWindow) return;
    var offer = this.currentOffer();
    this._detailWindow.setOffer(offer);
  };

  Window_TavernQuestBoard.prototype.cursorDown = function(wrap) {
    Window_Selectable.prototype.cursorDown.call(this, wrap);
    this.callHandler("cursorMove");
  };
  Window_TavernQuestBoard.prototype.cursorUp = function(wrap) {
    Window_Selectable.prototype.cursorUp.call(this, wrap);
    this.callHandler("cursorMove");
  };
  Window_TavernQuestBoard.prototype.cursorRight = function(wrap) {
    Window_Selectable.prototype.cursorRight.call(this, wrap);
    this.callHandler("cursorMove");
  };
  Window_TavernQuestBoard.prototype.cursorLeft = function(wrap) {
    Window_Selectable.prototype.cursorLeft.call(this, wrap);
    this.callHandler("cursorMove");
  };

  function Window_TavernQuestDetails() {
    this.initialize.apply(this, arguments);
  }
  Window_TavernQuestDetails.prototype = Object.create(Window_Base.prototype);
  Window_TavernQuestDetails.prototype.constructor = Window_TavernQuestDetails;

  Window_TavernQuestDetails.prototype.initialize = function(x, y, w, h) {
    Window_Base.prototype.initialize.call(this, x, y, w, h);
    this._offer = null;
    this.refresh();
  };

  Window_TavernQuestDetails.prototype.setOffer = function(offer) {
    if (this._offer === offer) return;
    this._offer = offer;
    this.refresh();
  };

  Window_TavernQuestDetails.prototype.refresh = function() {
    this.contents.clear();
    var offer = this._offer;
    if (!offer) {
      this.drawText("Select a contract.", 0, 0, this.contentsWidth(), "left");
      return;
    }
    var y = 0;
    var w = this.contentsWidth();

    this.changeTextColor(this.systemColor());
    this.drawText(offer.name, 0, y, w, "left");
    this.resetTextColor();
    y += this.lineHeight();

    var tierText = "Tier: " + offer.tier;
    this.drawText(tierText, 0, y, w, "left");
    y += this.lineHeight();

    var typeText = "Type: " + offer.types.join(", ");
    this.drawText(typeText, 0, y, w, "left");
    y += this.lineHeight();

    if (offer.goldRange) {
      var g = offer.goldRange;
      var gText = "Gold: " + g.min + " - " + g.max;
      this.drawText(gText, 0, y, w, "left");
      y += this.lineHeight();
    }

    if (offer.mapIds && offer.mapIds.length > 0) {
      var names = [];
      for (var i = 0; i < offer.mapIds.length; i++) {
        var nm = TavernQuest.mapName(offer.mapIds[i]);
        if (nm) names.push(nm);
      }
      if (names.length > 0) {
        this.drawText("Region: " + names.join(", "), 0, y, w, "left");
        y += this.lineHeight();
      }
    }
  };

  //-------------------------------------------------------------------------
  // Scene: Active Contracts
  //-------------------------------------------------------------------------

  function Scene_TavernQuestActive() {
    this.initialize.apply(this, arguments);
  }
  Scene_TavernQuestActive.prototype = Object.create(Scene_MenuBase.prototype);
  Scene_TavernQuestActive.prototype.constructor = Scene_TavernQuestActive;

  Scene_TavernQuestActive.prototype.initialize = function() {
    Scene_MenuBase.prototype.initialize.call(this);
  };

  Scene_TavernQuestActive.prototype.create = function() {
    Scene_MenuBase.prototype.create.call(this);
    this.createHeaderWindow();
    this.createListWindow();
    this.createDetailWindow();
    this.refreshList();
  };

  Scene_TavernQuestActive.prototype.createHeaderWindow = function() {
    var wx = 0;
    var wy = 0;
    var ww = Graphics.boxWidth;
    var wh = headerHeight(1);
    this._headerWindow = new Window_Base(wx, wy, ww, wh);
    this._headerWindow.drawText("Active Contracts", 0, 0, ww, "center");
    this.addWindow(this._headerWindow);
  };

  Scene_TavernQuestActive.prototype.createListWindow = function() {
    var wx = 0;
    var wy = this._headerWindow.height;
    var ww = Math.floor(Graphics.boxWidth * 0.4);
    var wh = Graphics.boxHeight - wy;
    this._listWindow = new Window_TavernQuestActiveList(wx, wy, ww, wh);
    this._listWindow.setHandler("cancel", this.popScene.bind(this));
    this.addWindow(this._listWindow);
  };

  Scene_TavernQuestActive.prototype.createDetailWindow = function() {
    var wx = this._listWindow.width;
    var wy = this._headerWindow.height;
    var ww = Graphics.boxWidth - wx;
    var wh = Graphics.boxHeight - wy;
    this._detailWindow = new Window_TavernQuestActiveDetails(wx, wy, ww, wh);
    this.addWindow(this._detailWindow);
    this._listWindow.setDetailWindow(this._detailWindow);
  };

  Scene_TavernQuestActive.prototype.refreshList = function() {
    var arr = TavernQuest.activeInstances();
    this._listWindow.setInstances(arr);
    this._listWindow.select(0);
    this._listWindow.activate();
  };

  function Window_TavernQuestActiveList() {
    this.initialize.apply(this, arguments);
  }
  Window_TavernQuestActiveList.prototype = Object.create(Window_Selectable.prototype);
  Window_TavernQuestActiveList.prototype.constructor = Window_TavernQuestActiveList;

  Window_TavernQuestActiveList.prototype.initialize = function(x, y, w, h) {
    this._instances = [];
    this._detailWindow = null;
    Window_Selectable.prototype.initialize.call(this, x, y, w, h);
    this.refresh();
  };

  Window_TavernQuestActiveList.prototype.setInstances = function(arr) {
    this._instances = arr || [];
    this.refresh();
  };

  Window_TavernQuestActiveList.prototype.maxItems = function() {
    return this._instances ? this._instances.length : 0;
  };

  Window_TavernQuestActiveList.prototype.setDetailWindow = function(win) {
    this._detailWindow = win;
  };

  Window_TavernQuestActiveList.prototype.currentInstance = function() {
    var idx = this.index();
    if (idx < 0 || idx >= this._instances.length) return null;
    return this._instances[idx];
  };

  Window_TavernQuestActiveList.prototype.refresh = function() {
    this.createContents();
    this.drawAllItems();
    this.updateDetail();
  };

  Window_TavernQuestActiveList.prototype.itemHeight = function() {
    return this.lineHeight() * 2;
  };

  Window_TavernQuestActiveList.prototype.drawItem = function(index) {
    var rect = this.itemRect(index);
    var inst = this._instances[index];
    if (!inst) return;
    var x = rect.x + this.textPadding();
    var y = rect.y + 4;
    var nameWidth = rect.width - this.textPadding() * 2;
    this.changeTextColor(this.normalColor());
    this.drawText(inst.name, x, y, nameWidth, "left");
    this.changeTextColor(this.textColor(2));
    var tierText = "Tier " + inst.tier;
    this.drawText(tierText, x, y + this.lineHeight(), nameWidth, "left");
    this.resetTextColor();
  };

  Window_TavernQuestActiveList.prototype.update = function() {
    Window_Selectable.prototype.update.call(this);
    this.updateDetail();
  };

  Window_TavernQuestActiveList.prototype.updateDetail = function() {
    if (!this._detailWindow) return;
    var inst = this.currentInstance();
    this._detailWindow.setInstance(inst);
  };

  function Window_TavernQuestActiveDetails() {
    this.initialize.apply(this, arguments);
  }
  Window_TavernQuestActiveDetails.prototype = Object.create(Window_Base.prototype);
  Window_TavernQuestActiveDetails.prototype.constructor = Window_TavernQuestActiveDetails;

  Window_TavernQuestActiveDetails.prototype.initialize = function(x, y, w, h) {
    Window_Base.prototype.initialize.call(this, x, y, w, h);
    this._inst = null;
    this.refresh();
  };

  Window_TavernQuestActiveDetails.prototype.setInstance = function(inst) {
    if (this._inst === inst) return;
    this._inst = inst;
    this.refresh();
  };

  Window_TavernQuestActiveDetails.prototype.refresh = function() {
    this.contents.clear();
    var inst = this._inst;
    if (!inst) {
      this.drawText("No active contracts.", 0, 0, this.contentsWidth(), "left");
      return;
    }

    var y = 0;
    var w = this.contentsWidth();

    this.changeTextColor(this.systemColor());
    this.drawText(inst.name, 0, y, w, "left");
    this.resetTextColor();
    y += this.lineHeight();

    this.drawText("Tier: " + inst.tier, 0, y, w, "left");
    y += this.lineHeight();

    var typeText = "Type: " + (inst.types.join(", "));
    this.drawText(typeText, 0, y, w, "left");
    y += this.lineHeight();

    var mapIds = inst.mapIds || (inst.mapId ? [inst.mapId] : []);
    if (mapIds.length > 0) {
      var names = [];
      for (var i = 0; i < mapIds.length; i++) {
        var nm = TavernQuest.mapName(mapIds[i]);
        if (nm) names.push(nm);
      }
      if (names.length > 0) {
        this.drawText("Region: " + names.join(", "), 0, y, w, "left");
        y += this.lineHeight();
      }
    }

    if (inst.hunt && inst.hunt.length > 0) {
      this.changeTextColor(this.systemColor());
      this.drawText("Hunt:", 0, y, w, "left");
      this.resetTextColor();
      y += this.lineHeight();
      for (var j = 0; j < inst.hunt.length; j++) {
        var h = inst.hunt[j];
        var enemy = $dataEnemies[h.enemyId];
        var name = enemy ? enemy.name : ("Enemy " + h.enemyId);
        var line = "- " + name + " " + h.current + "/" + h.required;
        this.drawText(line, this.textPadding(), y, w - this.textPadding(), "left");
        y += this.lineHeight();
      }
    }

    var gatherText = TavernQuest.gatherSummary(inst);
    if (gatherText) {
      this.changeTextColor(this.systemColor());
      this.drawText("Gather:", 0, y, w, "left");
      this.resetTextColor();
      y += this.lineHeight();
      var lines = gatherText.split(", ");
      for (var k = 0; k < lines.length; k++) {
        this.drawText("- " + lines[k], this.textPadding(), y, w - this.textPadding(), "left");
        y += this.lineHeight();
      }
    }

    y += this.lineHeight() / 2;
    var done = TavernQuest.isComplete(inst);
    this.changeTextColor(done ? this.textColor(3) : this.textColor(7));
    this.drawText(done ? "Ready to turn in." : "Not yet complete.", 0, y, w, "left");
    this.resetTextColor();
  };

  //-------------------------------------------------------------------------
  // Scene: Turn-In
  //-------------------------------------------------------------------------

  function Scene_TavernQuestTurnIn() {
    this.initialize.apply(this, arguments);
  }
  Scene_TavernQuestTurnIn.prototype = Object.create(Scene_MenuBase.prototype);
  Scene_TavernQuestTurnIn.prototype.constructor = Scene_TavernQuestTurnIn;

  Scene_TavernQuestTurnIn.prototype.initialize = function() {
    Scene_MenuBase.prototype.initialize.call(this);
  };

  Scene_TavernQuestTurnIn.prototype.create = function() {
    Scene_MenuBase.prototype.create.call(this);
    this.createHeaderWindow();
    this.createListWindow();
    this.createDetailWindow();
    this.refreshList();
  };

  Scene_TavernQuestTurnIn.prototype.createHeaderWindow = function() {
    var wx = 0;
    var wy = 0;
    var ww = Graphics.boxWidth;
    var wh = headerHeight(1);
    this._headerWindow = new Window_Base(wx, wy, ww, wh);
    this._headerWindow.drawText("Turn In Contracts", 0, 0, ww, "center");
    this.addWindow(this._headerWindow);
  };

  Scene_TavernQuestTurnIn.prototype.createListWindow = function() {
    var wx = 0;
    var wy = this._headerWindow.height;
    var ww = Math.floor(Graphics.boxWidth * 0.4);
    var wh = Graphics.boxHeight - wy;
    this._listWindow = new Window_TavernQuestTurnInList(wx, wy, ww, wh);
    this._listWindow.setHandler("ok", this.onTurnInOk.bind(this));
    this._listWindow.setHandler("cancel", this.popScene.bind(this));
    this.addWindow(this._listWindow);
  };

  Scene_TavernQuestTurnIn.prototype.createDetailWindow = function() {
    var wx = this._listWindow.width;
    var wy = this._headerWindow.height;
    var ww = Graphics.boxWidth - wx;
    var wh = Graphics.boxHeight - wy;
    this._detailWindow = new Window_TavernQuestActiveDetails(wx, wy, ww, wh);
    this.addWindow(this._detailWindow);
    this._listWindow.setDetailWindow(this._detailWindow);
  };

  Scene_TavernQuestTurnIn.prototype.refreshList = function() {
    var arr = TavernQuest.completableInstances();
    this._listWindow.setInstances(arr);
    this._listWindow.select(0);
    this._listWindow.activate();
  };

  Scene_TavernQuestTurnIn.prototype.onTurnInOk = function() {
    var inst = this._listWindow.currentInstance();
    if (!inst) {
      this._listWindow.activate();
      return;
    }
    TavernQuest.turnIn(inst.uid);
    this.refreshList();
  };

  function Window_TavernQuestTurnInList() {
    this.initialize.apply(this, arguments);
  }
  Window_TavernQuestTurnInList.prototype = Object.create(Window_TavernQuestActiveList.prototype);
  Window_TavernQuestTurnInList.prototype.constructor = Window_TavernQuestTurnInList;

  //-------------------------------------------------------------------------
  // Plugin Commands
  //-------------------------------------------------------------------------

  var _TQ_Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _TQ_Game_Interpreter_pluginCommand.call(this, command, args);

    if (command === "TavernQuest") {
      var sub = (args[0] || "").toLowerCase();
      if (sub === "openboard") {
        SceneManager.push(Scene_TavernQuestBoard);
      } else if (sub === "openactive") {
        SceneManager.push(Scene_TavernQuestActive);
      } else if (sub === "openturnin") {
        SceneManager.push(Scene_TavernQuestTurnIn);
      } else if (sub === "accept") {
        var id = Number(args[1] || 0);
        if (id > 0) {
          TavernQuest.newInstanceFromTemplate(id);
        }
      } else if (sub === "debuglist") {
        log("Instances:", JSON.parse(JSON.stringify(TavernQuest.instances())));
      }
    }
  };

  //-------------------------------------------------------------------------
  // TavernCore integration (optional)
  //-------------------------------------------------------------------------

  if (window.TavernCore && typeof TavernCore.register === "function") {
    TavernCore.register("quest", {
      openBoard: function(interpreter, args) {
        SceneManager.push(Scene_TavernQuestBoard);
      },
      openActive: function(interpreter, args) {
        SceneManager.push(Scene_TavernQuestActive);
      },
      openTurnIn: function(interpreter, args) {
        SceneManager.push(Scene_TavernQuestTurnIn);
      },
      accept: function(interpreter, args) {
        var id = Number(args[0] || 0);
        if (id > 0) {
          TavernQuest.newInstanceFromTemplate(id);
        }
      },
      enemyKilled: function(interpreter, args) {
        var enemyId = Number(args[0] || 0);
        if (enemyId > 0) {
          TavernQuest.onEnemyDefeated(enemyId);
        }
      },
      debugList: function() {
        log("Instances:", JSON.parse(JSON.stringify(TavernQuest.instances())));
      }
    });
  }

})();