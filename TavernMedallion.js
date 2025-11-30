//=============================================================================
// TavernMedallion.js
//=============================================================================
/*:
 * @target MZ MV
 * @plugindesc v1.0 Medallion scene with Tavern Rank, Titles & TAB shortcut. 
 * @author Rick + LUCY
 *
 * @param EnableTabShortcut
 * @text Enable TAB Medallion
 * @type boolean
 * @default true
 * @desc If true, pressing TAB on the map opens the Medallion scene.
 *
 * @param DefaultRank
 * @text Default Tavern Rank
 * @type text
 * @default Unranked
 *
 * @param Titles
 * @text Title Definitions
 * @type struct<TMTitle>[]
 * @default []
 * @desc Master list of possible titles. Use IDs in events.
 *
 * @help
 * ============================================================================
 * TavernMedallion.js
 * ============================================================================
 * FEATURES:
 *  - Custom Medallion scene (2 pages: Stats & Equipment)
 *  - Tavern Rank string, settable from events
 *  - Titles system for the PLAYER (actor 1):
 *      * Titles are defined in plugin parameters
 *      * Each title has param/xparam/sparam boosts
 *      * One Active Title at a time
 *      * Active Title is prefixed to actor 1's displayed name
 *  - Titles list on Stats page:
 *      * Actor 1: can change Active Title
 *      * Other actors: view-only
 *  - Equipment page shows current gear
 *  - Equip page has "See Grimoire" action (opens Skill scene)
 *  - Optional TAB shortcut to open Medallion from map
 *
 * ============================================================================
 * PLUGIN COMMANDS (MV style)
 * ============================================================================
 *
 *  TavernMedallion SetRank <text...>
 *    - Sets the Tavern Rank string.
 *    - Example:
 *        TavernMedallion SetRank Copper Whelp
 *
 *  TavernMedallion AddTitle <TitleId>
 *    - Unlocks a title for the player (actor 1).
 *
 *  TavernMedallion RemoveTitle <TitleId>
 *    - Removes a title from the player's unlocked list.
 *
 *  TavernMedallion SetActiveTitle <TitleId>
 *    - Sets the player's active title (must be unlocked).
 *
 *  TavernMedallion ClearActiveTitle
 *    - Clears the active title for the player.
 *
 * ============================================================================
 * SCRIPT API
 * ============================================================================
 *
 *  TavernMedallion.setRank("Bronze Drifter");
 *  TavernMedallion.rank(); // returns string
 *
 *  TavernMedallion.addTitle("Hollowborn");
 *  TavernMedallion.removeTitle("Hollowborn");
 *  TavernMedallion.setActiveTitle("Hollowborn");
 *  TavernMedallion.clearActiveTitle();
 *
 *  SceneManager.push(Scene_TavernMedallion);
 *
 * ============================================================================
 * TAB SHORTCUT
 * ============================================================================
 * - Controlled by plugin parameter "Enable TAB Medallion".
 * - If true, pressing TAB on the map will open the Medallion scene.
 *
 */

 /*~struct~TMTitle:
  * @param Id
  * @text Title Id
  * @type text
  * @desc Internal ID used in events/script (e.g. Hollowborn)
  *
  * @param Name
  * @text Display Name
  * @type text
  * @desc The visible name & prefix (e.g. Hollowborn)
  *
  * @param Description
  * @text Description
  * @type note
  * @desc Optional flavor text.
  *
  * @param ParamEffects
  * @text Param Effects
  * @type text
  * @desc Same syntax as TavernLoot param: line, e.g. "hp +50, atk +5, exr +10%"
  */

var Imported = Imported || {};
Imported.TavernMedallion = true;

var TavernMedallion = TavernMedallion || {};

(function() {
  "use strict";

  //==========================================================================
  // Parameters
  //==========================================================================

  var PLUGIN_NAME = "TavernMedallion";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var ENABLE_TAB_SHORTCUT = String(params["EnableTabShortcut"] || "true") === "true";
  var DEFAULT_RANK        = String(params["DefaultRank"] || "Unranked");

  var rawTitles;
  try {
    rawTitles = JSON.parse(params["Titles"] || "[]");
  } catch(e) {
    rawTitles = [];
  }

  var TitleDataList = [];
  var TitleDataById = {};

  rawTitles.forEach(function(entry) {
    try {
      var obj = JSON.parse(entry);
      var id   = (obj.Id || "").trim();
      var name = (obj.Name || "").trim();
      var desc = obj.Description || "";
      var eff  = (obj.ParamEffects || "").trim();
      if (id) {
        var t = {
          id: id,
          name: name || id,
          description: desc,
          paramEffects: eff
        };
        TitleDataList.push(t);
        TitleDataById[id] = t;
      }
    } catch(e) {
      // ignore bad entry
    }
  });

  TavernMedallion._enableTab = ENABLE_TAB_SHORTCUT;
  TavernMedallion.titleData = function(id) {
    if (!id) return null;
    return TitleDataById[id] || null;
  };
  TavernMedallion.allTitles = function() {
    return TitleDataList.slice();
  };

  //==========================================================================
  // TAB key mapping
  //==========================================================================

  Input.keyMapper[9] = "tab"; // TAB

  //==========================================================================
  // Rank handling (Game_System)
  //==========================================================================

  Game_System.prototype.tavernRank = function() {
    if (this._tavernRank == null) this._tavernRank = DEFAULT_RANK;
    return this._tavernRank;
  };

  Game_System.prototype.setTavernRank = function(str) {
    this._tavernRank = String(str || "");
  };

  TavernMedallion.setRank = function(str) {
    $gameSystem.setTavernRank(str);
  };

  TavernMedallion.rank = function() {
    return $gameSystem.tavernRank();
  };

  //==========================================================================
  // Title param mapping
  //==========================================================================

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

  function ensureTitleParamArrays(actor) {
    if (!actor._tavernTitleCoreParams) {
      actor._tavernTitleCoreParams = [0,0,0,0,0,0,0,0];
    }
    if (!actor._tavernTitleXParams) {
      actor._tavernTitleXParams = [];
      for (var i = 0; i < 10; i++) actor._tavernTitleXParams[i] = 0;
    }
    if (!actor._tavernTitleSParams) {
      actor._tavernTitleSParams = [];
      for (var j = 0; j < 10; j++) actor._tavernTitleSParams[j] = 0;
    }
  }

  function resetTitleParamArrays(actor) {
    ensureTitleParamArrays(actor);
    for (var i = 0; i < actor._tavernTitleCoreParams.length; i++) {
      actor._tavernTitleCoreParams[i] = 0;
    }
    for (var x = 0; x < actor._tavernTitleXParams.length; x++) {
      actor._tavernTitleXParams[x] = 0;
    }
    for (var s = 0; s < actor._tavernTitleSParams.length; s++) {
      actor._tavernTitleSParams[s] = 0;
    }
  }

  function applyTitleEffectsToActor(actor, title) {
    if (!title) return;
    var line = title.paramEffects || "";
    line = line.trim();
    if (!line) return;

    ensureTitleParamArrays(actor);

    var segs = line.split(",").map(function(s){return s.trim();}).filter(Boolean);

    segs.forEach(function(seg) {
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

      if (CORE_PARAM_MAP.hasOwnProperty(key)) {
        var pid = CORE_PARAM_MAP[key];
        actor._tavernTitleCoreParams[pid] += delta;
      } else if (X_PARAM_MAP.hasOwnProperty(key)) {
        var xid = X_PARAM_MAP[key];
        actor._tavernTitleXParams[xid] += delta;
      } else if (S_PARAM_MAP.hasOwnProperty(key)) {
        var sid = S_PARAM_MAP[key];
        actor._tavernTitleSParams[sid] += delta;
      }
    });
  }

  //==========================================================================
  // Game_Actor: Title management
  //==========================================================================

  var _Game_Actor_initMembers = Game_Actor.prototype.initMembers;
  Game_Actor.prototype.initMembers = function() {
    _Game_Actor_initMembers.call(this);
    this._tavernTitles = [];
    this._activeTavernTitleId = null;
    this._tavernTitleCoreParams = null;
    this._tavernTitleXParams = null;
    this._tavernTitleSParams = null;
  };

  Game_Actor.prototype.tavernTitles = function() {
    if (!this._tavernTitles) this._tavernTitles = [];
    return this._tavernTitles;
  };

  Game_Actor.prototype.addTavernTitle = function(id) {
    id = String(id || "");
    if (!id) return;
    var list = this.tavernTitles();
    if (!TitleDataById[id]) return;
    if (!list.includes(id)) list.push(id);
  };

  Game_Actor.prototype.removeTavernTitle = function(id) {
    id = String(id || "");
    var list = this.tavernTitles();
    var index = list.indexOf(id);
    if (index >= 0) list.splice(index, 1);
    if (this._activeTavernTitleId === id) {
      this._activeTavernTitleId = null;
      resetTitleParamArrays(this);
      this.refresh();
    }
  };

  Game_Actor.prototype.hasTavernTitle = function(id) {
    return this.tavernTitles().includes(String(id || ""));
  };

  Game_Actor.prototype.activeTavernTitleId = function() {
    return this._activeTavernTitleId || null;
  };

  Game_Actor.prototype.setActiveTavernTitle = function(id) {
    id = String(id || "");
    if (!id) {
      this.clearActiveTavernTitle();
      return;
    }
    if (!this.hasTavernTitle(id)) return;
    this._activeTavernTitleId = id;
    resetTitleParamArrays(this);
    var t = TitleDataById[id];
    applyTitleEffectsToActor(this, t);
    this.refresh();
  };

  Game_Actor.prototype.clearActiveTavernTitle = function() {
    this._activeTavernTitleId = null;
    resetTitleParamArrays(this);
    this.refresh();
  };

  function playerActor() {
    return $gameActors.actor(1);
  }

  TavernMedallion.addTitle = function(id) {
    var a = playerActor();
    if (a) a.addTavernTitle(id);
  };

  TavernMedallion.removeTitle = function(id) {
    var a = playerActor();
    if (a) a.removeTavernTitle(id);
  };

  TavernMedallion.setActiveTitle = function(id) {
    var a = playerActor();
    if (a) a.setActiveTavernTitle(id);
  };

  TavernMedallion.clearActiveTitle = function() {
    var a = playerActor();
    if (a) a.clearActiveTitle();
  };

  //==========================================================================
  // Param hooks
  //==========================================================================

  var _Game_Actor_param = Game_Actor.prototype.param;
  Game_Actor.prototype.param = function(paramId) {
    var v = _Game_Actor_param.call(this, paramId);
    if (this._tavernTitleCoreParams) {
      v += this._tavernTitleCoreParams[paramId] || 0;
    }
    return v;
  };

  var _Game_Actor_xparam = Game_Actor.prototype.xparam;
  Game_Actor.prototype.xparam = function(xparamId) {
    var v = _Game_Actor_xparam.call(this, xparamId);
    if (this._tavernTitleXParams) {
      v += this._tavernTitleXParams[xparamId] || 0;
    }
    return v;
  };

  var _Game_Actor_sparam = Game_Actor.prototype.sparam;
  Game_Actor.prototype.sparam = function(sparamId) {
    var v = _Game_Actor_sparam.call(this, sparamId);
    if (this._tavernTitleSParams) {
      v += this._tavernTitleSParams[sparamId] || 0;
    }
    return v;
  };

  //==========================================================================
  // Name prefixing for actor 1
  //==========================================================================

  var _Game_Actor_name = Game_Actor.prototype.name;
  Game_Actor.prototype.baseName = function() {
    return _Game_Actor_name.call(this);
  };

  Game_Actor.prototype.name = function() {
    var base = this.baseName();
    if (this.actorId() !== 1) return base;
    var id = this._activeTavernTitleId;
    if (!id) return base;
    var data = TitleDataById[id];
    if (!data || !data.name) return base;
    return data.name + " " + base;
  };

  //==========================================================================
  // Plugin Commands (MV)
  //==========================================================================

  var _Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _Game_Interpreter_pluginCommand.call(this, command, args);

    if (command.toLowerCase() === "tavernmedallion") {
      var sub = (args[0] || "").toLowerCase();
      if (sub === "setrank") {
        var text = args.slice(1).join(" ");
        TavernMedallion.setRank(text);
      } else if (sub === "addtitle") {
        TavernMedallion.addTitle(args[1]);
      } else if (sub === "removetitle") {
        TavernMedallion.removeTitle(args[1]);
      } else if (sub === "setactivetitle") {
        TavernMedallion.setActiveTitle(args[1]);
      } else if (sub === "clearactivetitle") {
        TavernMedallion.clearActiveTitle();
      }
    }
  };

  //==========================================================================
  // TAB shortcut (Scene_Map)
  //==========================================================================

  var _Scene_Map_update = Scene_Map.prototype.update;
  Scene_Map.prototype.update = function() {
    _Scene_Map_update.call(this);
    if (!TavernMedallion._enableTab) return;
    if (!this.isActive()) return;
    if (SceneManager.isSceneChanging()) return;
    if (Input.isTriggered("tab")) {
      SceneManager.push(Scene_TavernMedallion);
    }
  };

  //==========================================================================
  // Scene_TavernMedallion
  //==========================================================================

  window.Scene_TavernMedallion = function() {
    this.initialize.apply(this, arguments);
  };
  var Scene_TavernMedallion = window.Scene_TavernMedallion;

  Scene_TavernMedallion.prototype = Object.create(Scene_MenuBase.prototype);
  Scene_TavernMedallion.prototype.constructor = Scene_TavernMedallion;

  Scene_TavernMedallion.prototype.initialize = function() {
    Scene_MenuBase.prototype.initialize.call(this);
    this._pageIndex = 0; // 0 = stats, 1 = equip
  };

  Scene_TavernMedallion.prototype.create = function() {
    Scene_MenuBase.prototype.create.call(this);
    this.createHelpWindow();
    this.createHeaderWindow();
    this.createStatsWindow();
    this.createTitleWindow();
    this.createEquipWindow();
    this.refreshAll();
  };

  Scene_TavernMedallion.prototype.createHeaderWindow = function() {
    var wx = 0;
    var wy = this._helpWindow.height;
    var ww = Graphics.boxWidth;
    var wh = this._helpWindow.fittingHeight(2);
    this._headerWindow = new Window_TavernMedallionHeader(wx, wy, ww, wh);
    this.addWindow(this._headerWindow);
  };

  Scene_TavernMedallion.prototype.mainAreaRect = function() {
    var x = 0;
    var y = this._headerWindow.y + this._headerWindow.height;
    var w = Graphics.boxWidth;
    var h = Graphics.boxHeight - y - this._helpWindow.height;
    return new Rectangle(x, y, w, h);
  };

  Scene_TavernMedallion.prototype.createStatsWindow = function() {
    var rect = this.mainAreaRect();
    var hStats = rect.height * 0.6;
    var statsRect = new Rectangle(rect.x, rect.y, rect.width, hStats);
    this._statsWindow = new Window_TavernMedallionStats(statsRect);
    this.addWindow(this._statsWindow);
  };

  Scene_TavernMedallion.prototype.createTitleWindow = function() {
    var rect = this.mainAreaRect();
    var y = rect.y + rect.height * 0.6;
    var h = rect.height * 0.4;
    var titleRect = new Rectangle(rect.x, y, rect.width, h);
    this._titleWindow = new Window_TavernMedallionTitles(titleRect);
    this._titleWindow.setHandler("ok",    this.onTitleOk.bind(this));
    this._titleWindow.setHandler("cancel",this.onTitleCancel.bind(this));
    this.addWindow(this._titleWindow);
  };

  Scene_TavernMedallion.prototype.createEquipWindow = function() {
    var rect = this.mainAreaRect();
    this._equipWindow = new Window_TavernMedallionEquip(rect);
    this._equipWindow.setHandler("ok",    this.onEquipOk.bind(this));
    this._equipWindow.setHandler("cancel",this.onEquipCancel.bind(this));
    this.addWindow(this._equipWindow);
  };

  Scene_TavernMedallion.prototype.actor = function() {
    return this._actor || $gameParty.menuActor();
  };

  Scene_TavernMedallion.prototype.start = function() {
    Scene_MenuBase.prototype.start.call(this);
    this._actor = $gameParty.menuActor() || $gameParty.leader();
    this.refreshAll();
    this.updatePageVisibility();
    this._titleWindow.activate();
  };

  Scene_TavernMedallion.prototype.refreshAll = function() {
    var actor = this.actor();
    this._headerWindow.setActor(actor);
    this._statsWindow.setActor(actor);
    this._titleWindow.setActor(actor);
    this._equipWindow.setActor(actor);
    this.updateHelpText();
  };

  Scene_TavernMedallion.prototype.update = function() {
    Scene_MenuBase.prototype.update.call(this);
    this.updatePageSwitch();
    this.updateActorChange();
  };

  // WASD + arrow support
  Scene_TavernMedallion.prototype.updatePageSwitch = function() {
    if (Input.isTriggered("left") || Input.isTriggered("a")) {
      this.changePage(-1);
    } else if (Input.isTriggered("right") || Input.isTriggered("d")) {
      this.changePage(+1);
    }
  };

  Scene_TavernMedallion.prototype.changePage = function(delta) {
    var newIndex = this._pageIndex + delta;
    if (newIndex < 0) newIndex = 1;
    if (newIndex > 1) newIndex = 0;
    if (newIndex === this._pageIndex) return;
    this._pageIndex = newIndex;
    this.updatePageVisibility();
    this.updateHelpText();
  };

  // WASD + arrow support
  Scene_TavernMedallion.prototype.updateActorChange = function() {
    if (Input.isTriggered("up") || Input.isTriggered("w")) {
      this.changeActor(-1);
    } else if (Input.isTriggered("down") || Input.isTriggered("s")) {
      this.changeActor(+1);
    }
  };

  Scene_TavernMedallion.prototype.changeActor = function(delta) {
    var index = $gameParty.members().indexOf(this.actor());
    if (index < 0) index = 0;
    var length = $gameParty.members().length;
    index = (index + delta + length) % length;
    $gameParty.setMenuActor($gameParty.members()[index]);
    this._actor = $gameParty.menuActor();
    this.refreshAll();
  };

  Scene_TavernMedallion.prototype.updatePageVisibility = function() {
    if (this._pageIndex === 0) {
      this._statsWindow.show();
      this._titleWindow.show();
      this._equipWindow.hide();
      if (this.actor().actorId() === 1) {
        this._titleWindow.activate();
      } else {
        this._titleWindow.deactivate();
      }
    } else {
      this._statsWindow.hide();
      this._titleWindow.hide();
      this._equipWindow.show();
      this._equipWindow.activate();
    }
  };

  Scene_TavernMedallion.prototype.updateHelpText = function() {
    if (this._pageIndex === 0) {
      if (this.actor().actorId() === 1) {
        this._helpWindow.setText("W/S: Change Actor  A/D: Page  Enter: Select Title");
      } else {
        this._helpWindow.setText("W/S: Change Actor  A/D: Page  (Titles view-only)");
      }
    } else {
      this._helpWindow.setText("W/S: Change Actor  A/D: Page  Enter: See Grimoire");
    }
  };

  Scene_TavernMedallion.prototype.onTitleOk = function() {
    var actor = this.actor();
    if (actor.actorId() !== 1) {
      this._titleWindow.activate();
      return;
    }
    var id = this._titleWindow.selectedTitleId();
    if (id) {
      actor.setActiveTavernTitle(id);
      this.refreshAll();
    }
    this._titleWindow.activate();
  };

  Scene_TavernMedallion.prototype.onTitleCancel = function() {
    this.popScene();
  };

  // FIX: open skills without prepareNextScene
  Scene_TavernMedallion.prototype.onEquipOk = function() {
    var actor = this.actor();
    $gameParty.setMenuActor(actor);
    SceneManager.push(Scene_Skill);
  };

  Scene_TavernMedallion.prototype.onEquipCancel = function() {
    this.popScene();
  };

  //==========================================================================
  // Windows
  //==========================================================================

  function Window_TavernMedallionHeader() {
    this.initialize.apply(this, arguments);
  }

  Window_TavernMedallionHeader.prototype = Object.create(Window_Base.prototype);
  Window_TavernMedallionHeader.prototype.constructor = Window_TavernMedallionHeader;

  Window_TavernMedallionHeader.prototype.initialize = function(x, y, w, h) {
    Window_Base.prototype.initialize.call(this, x, y, w, h);
    this._actor = null;
  };

  Window_TavernMedallionHeader.prototype.setActor = function(actor) {
    if (this._actor !== actor) {
      this._actor = actor;
      this.refresh();
    }
  };

  Window_TavernMedallionHeader.prototype.refresh = function() {
    this.contents.clear();
    if (!this._actor) return;
    var name = this._actor.name();
    var rank = $gameSystem.tavernRank();
    this.changeTextColor(this.systemColor());
    this.drawText("Medallion", 0, 0, this.contentsWidth(), "left");
    this.resetTextColor();
    this.drawText(name, 0, this.lineHeight(), this.contentsWidth()/2, "left");
    this.drawText("Rank: " + rank, this.contentsWidth()/2, this.lineHeight(), this.contentsWidth()/2, "right");
  };

  function Window_TavernMedallionStats() {
    this.initialize.apply(this, arguments);
  }

  Window_TavernMedallionStats.prototype = Object.create(Window_Base.prototype);
  Window_TavernMedallionStats.prototype.constructor = Window_TavernMedallionStats;

  Window_TavernMedallionStats.prototype.initialize = function(rect) {
    Window_Base.prototype.initialize.call(this, rect.x, rect.y, rect.width, rect.height);
    this._actor = null;
  };

  Window_TavernMedallionStats.prototype.setActor = function(actor) {
    if (this._actor !== actor) {
      this._actor = actor;
      this.refresh();
    }
  };

  Window_TavernMedallionStats.prototype.refresh = function() {
    this.contents.clear();
    if (!this._actor) return;

    var actor = this._actor;
    var baseActor = JsonEx.makeDeepCopy(actor);
    if (baseActor.clearEquipments) {
      baseActor.clearEquipments();
      baseActor.refresh();
    }

    var lh = this.lineHeight();
    var x0 = 0;
    var x1 = this.contentsWidth() / 2;
    var y  = 0;

    this.changeTextColor(this.systemColor());
    this.drawText("Stat", x0, y, x1 - x0);
    this.drawText("Base", x1 - 80, y, 80, "right");
    this.drawText("With Gear", x1, y, x1 - x0, "right");
    this.resetTextColor();
    y += lh;

    var labels = ["MHP","MMP","ATK","DEF","MAT","MDF","AGI","LUK"];
    for (var i = 0; i < 8; i++) {
      var baseVal = baseActor.param(i);
      var gearVal = actor.param(i);
      this.drawText(labels[i], x0, y, 100);
      this.drawText(String(baseVal), x1 - 80, y, 80, "right");
      this.drawText(String(gearVal), x1, y, x1 - x0, "right");
      y += lh;
    }

    y += lh / 2;
    this.changeTextColor(this.systemColor());
    this.drawText("Extra Params", x0, y, this.contentsWidth());
    this.resetTextColor();
    y += lh;

    function pct(v) {
      return (v * 100).toFixed(0) + "%";
    }

    var xpLabels = [
      ["HIT", 0],
      ["EVA", 1],
      ["CRI", 2]
    ];
    xpLabels.forEach(function(pair) {
      var label = pair[0];
      var id    = pair[1];
      var bv = baseActor.xparam(id);
      var gv = actor.xparam(id);
      this.drawText(label, x0, y, 100);
      this.drawText(pct(bv), x1 - 80, y, 80, "right");
      this.drawText(pct(gv), x1, y, x1 - x0, "right");
      y += lh;
    }, this);

    var spLabels = [
      ["TGR", 0],
      ["PDR", 6],
      ["EXR", 9]
    ];
    spLabels.forEach(function(pair) {
      var label = pair[0];
      var id    = pair[1];
      var bv = baseActor.sparam(id);
      var gv = actor.sparam(id);
      this.drawText(label, x0, y, 100);
      this.drawText(pct(bv), x1 - 80, y, 80, "right");
      this.drawText(pct(gv), x1, y, x1 - x0, "right");
      y += lh;
    }, this);
  };

  function Window_TavernMedallionTitles() {
    this.initialize.apply(this, arguments);
  }

  Window_TavernMedallionTitles.prototype = Object.create(Window_Selectable.prototype);
  Window_TavernMedallionTitles.prototype.constructor = Window_TavernMedallionTitles;

  Window_TavernMedallionTitles.prototype.initialize = function(rect) {
    this._data = [];
    Window_Selectable.prototype.initialize.call(this, rect.x, rect.y, rect.width, rect.height);
    this._actor = null;
  };

  Window_TavernMedallionTitles.prototype.maxItems = function() {
    return this._data ? this._data.length : 0;
  };

  Window_TavernMedallionTitles.prototype.setActor = function(actor) {
    if (this._actor !== actor) {
      this._actor = actor;
      this.refresh();
      this.select(0);
    }
  };

  Window_TavernMedallionTitles.prototype.refresh = function() {
    this._data = [];
    this.contents.clear();
    if (!this._actor) return;

    var titles = this._actor.tavernTitles();
    for (var i = 0; i < titles.length; i++) {
      var id = titles[i];
      var data = TitleDataById[id];
      if (data) this._data.push(data);
    }
    this.createContents();
    Window_Selectable.prototype.refresh.call(this);
  };

  Window_TavernMedallionTitles.prototype.drawItem = function(index) {
    var rect = this.itemRectForText(index);
    var data = this._data[index];
    if (!data) return;

    var activeId = this._actor.activeTavernTitleId();
    var isActive = (activeId === data.id);

    var prefix = isActive ? "[*] " : "    ";

    this.changeTextColor(this.normalColor());
    this.drawText(prefix + data.name, rect.x, rect.y, rect.width);

    if (data.paramEffects) {
      this.changeTextColor(this.systemColor());
      this.drawText(data.paramEffects, rect.x, rect.y + this.lineHeight(), rect.width);
    }
    this.resetTextColor();
  };

  Window_TavernMedallionTitles.prototype.itemHeight = function() {
    return this.lineHeight() * 2;
  };

  Window_TavernMedallionTitles.prototype.selectedTitleId = function() {
    var idx = this.index();
    var data = this._data[idx];
    return data ? data.id : null;
  };

  function Window_TavernMedallionEquip() {
    this.initialize.apply(this, arguments);
  }

  Window_TavernMedallionEquip.prototype = Object.create(Window_Selectable.prototype);
  Window_TavernMedallionEquip.prototype.constructor = Window_TavernMedallionEquip;

  Window_TavernMedallionEquip.prototype.initialize = function(rect) {
    this._data = [];
    Window_Selectable.prototype.initialize.call(this, rect.x, rect.y, rect.width, rect.height);
    this._actor = null;
  };

  Window_TavernMedallionEquip.prototype.maxItems = function() {
    var len = this._data ? this._data.length : 0;
    return len + 1;
  };

  Window_TavernMedallionEquip.prototype.setActor = function(actor) {
    if (this._actor !== actor) {
      this._actor = actor;
      this.refresh();
      this.select(0);
    }
  };

  Window_TavernMedallionEquip.prototype.refresh = function() {
    this.contents.clear();
    this._data = [];
    if (!this._actor) return;

    var slots = this._actor.equipSlots();
    for (var i = 0; i < slots.length; i++) {
      this._data.push(i);
    }
    this.createContents();
    Window_Selectable.prototype.refresh.call(this);
  };

  Window_TavernMedallionEquip.prototype.drawItem = function(index) {
    var rect = this.itemRectForText(index);
    if (!this._actor) return;

    if (index < this._data.length) {
      var slotId = this._data[index];
      var etypeId = this._actor.equipSlots()[slotId];
      var slotName = etypeId ? $dataSystem.equipTypes[etypeId] : "";
      var item = this._actor.equips()[slotId];
      this.changeTextColor(this.systemColor());
      this.drawText(slotName, rect.x, rect.y, 120);
      this.resetTextColor();
      var name = item ? item.name : "-";
      this.drawText(name, rect.x + 120, rect.y, rect.width - 120);
    } else {
      this.changeTextColor(this.systemColor());
      this.drawText("See Grimoire", rect.x, rect.y, rect.width, "center");
      this.resetTextColor();
    }
  };

})();