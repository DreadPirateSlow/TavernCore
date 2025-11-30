//=============================================================================
// TavernMedallionPlus.js
//=============================================================================
/*:
 * @target MZ MV
 * @plugindesc v1.4 QoL extensions for TavernMedallion (full params, adjustable/taller & scrollable stats, equip info panel, [No Title], commands). 
 * @author Rick + LUCY
 *
 * @param UseWASDEnhancements
 * @text Use WASD Enhancements
 * @type boolean
 * @default true
 *
 * @param EnableNoTitleRow
 * @text Add [No Title] option
 * @type boolean
 * @default true
 *
 * @param StatsWindowHeightRate
 * @text Stats Window Height Rate
 * @type number
 * @decimals 2
 * @min 0.40
 * @max 0.95
 * @default 0.70
 * @desc Fraction of the Medallion main area used by the stats window (e.g. 0.70 = 70%, 0.80 = 80%).
 *
 * @help
 * Load this UNDER TavernMedallion in the Plugin Manager.
 *
 * Plugin Commands (MV):
 *   TavernMedallionPlus Open
 *   TavernMedallionPlus EnableTab
 *   TavernMedallionPlus DisableTab
 */

var Imported = Imported || {};
Imported.TavernMedallionPlus = true;

var TavernMedallionPlus = TavernMedallionPlus || {};

(function() {
  "use strict";

  if (!Imported.TavernMedallion) {
    console.error("TavernMedallionPlus: TavernMedallion.js not found or not loaded before this plugin.");
    return;
  }

  var PLUGIN_NAME = "TavernMedallionPlus";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var USE_WASD        = String(params["UseWASDEnhancements"] || "true") === "true";
  var ENABLE_NO_TITLE = String(params["EnableNoTitleRow"] || "true") === "true";

  var STATS_HEIGHT_RATE = Number(params["StatsWindowHeightRate"] || 0.70);
  if (isNaN(STATS_HEIGHT_RATE)) STATS_HEIGHT_RATE = 0.70;
  STATS_HEIGHT_RATE = Math.max(0.40, Math.min(0.95, STATS_HEIGHT_RATE));

  //--------------------------------------------------------------------------
  // Helpers
  //--------------------------------------------------------------------------

  function symbolForKeyCode(code) {
    return Input.keyMapper ? Input.keyMapper[code] : null;
  }

  //--------------------------------------------------------------------------
  // Plugin Commands
  //--------------------------------------------------------------------------

  var _Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _Game_Interpreter_pluginCommand.call(this, command, args);

    if (command.toLowerCase() === "tavernmedallionplus") {
      var sub = (args[0] || "").toLowerCase();

      if (sub === "open") {
        if (typeof Scene_TavernMedallion !== "undefined") {
          SceneManager.push(Scene_TavernMedallion);
        }

      } else if (sub === "enabletab") {
        if (typeof TavernMedallion !== "undefined") {
          TavernMedallion._enableTab = true;
        }

      } else if (sub === "disabletab") {
        if (typeof TavernMedallion !== "undefined") {
          TavernMedallion._enableTab = false;
        }
      }
    }
  };

  //--------------------------------------------------------------------------
  // WASD Enhancements
  //--------------------------------------------------------------------------

  if (typeof Scene_TavernMedallion !== "undefined" && USE_WASD) {

    var _Scene_TavernMed_updatePageSwitch = Scene_TavernMedallion.prototype.updatePageSwitch;
    Scene_TavernMedallion.prototype.updatePageSwitch = function() {
      var oldIndex = this._pageIndex;
      _Scene_TavernMed_updatePageSwitch.call(this);

      if (this._pageIndex === oldIndex) {
        var symLeft  = symbolForKeyCode(65); // A
        var symRight = symbolForKeyCode(68); // D

        if (symLeft && Input.isTriggered(symLeft)) {
          this.changePage(-1);
        } else if (symRight && Input.isTriggered(symRight)) {
          this.changePage(+1);
        }
      }
    };

    var _Scene_TavernMed_updateActorChange = Scene_TavernMedallion.prototype.updateActorChange;
    Scene_TavernMedallion.prototype.updateActorChange = function() {
      var oldActor = this.actor();
      _Scene_TavernMed_updateActorChange.call(this);

      if (this.actor() === oldActor) {
        var symUp   = symbolForKeyCode(87); // W
        var symDown = symbolForKeyCode(83); // S

        if (symUp && Input.isTriggered(symUp)) {
          this.changeActor(-1);
        } else if (symDown && Input.isTriggered(symDown)) {
          this.changeActor(+1);
        }
      }
    };
  }

  //--------------------------------------------------------------------------
  // [No Title] row for Actor 1
  //--------------------------------------------------------------------------

  if (ENABLE_NO_TITLE && typeof Window_TavernMedallionTitles !== "undefined") {

    var _W_TavTitle_refresh = Window_TavernMedallionTitles.prototype.refresh;
    Window_TavernMedallionTitles.prototype.refresh = function() {
      this._hasNoTitleRow = false;
      _W_TavTitle_refresh.call(this);

      if (!this._actor || !this._data) return;

      if (this._actor.actorId && this._actor.actorId() === 1 && this._data.length > 0) {
        if (!this._hasNoTitleRow) {
          this._data.unshift({
            id: null,
            name: "[No Title]",
            paramEffects: ""
          });
          this._hasNoTitleRow = true;
        }
        this.createContents();
        Window_Selectable.prototype.refresh.call(this);
      }
    };

    var _W_TavTitle_maxItems = Window_TavernMedallionTitles.prototype.maxItems;
    Window_TavernMedallionTitles.prototype.maxItems = function() {
      return this._data ? this._data.length : _W_TavTitle_maxItems.call(this);
    };

    var _W_TavTitle_drawItem = Window_TavernMedallionTitles.prototype.drawItem;
    Window_TavernMedallionTitles.prototype.drawItem = function(index) {
      var rect = this.itemRectForText(index);
      var data = this._data && this._data[index];

      if (data && data.id === null) {
        this.changeTextColor(this.systemColor());
        this.drawText("[No Title]", rect.x, rect.y, rect.width);
        this.resetTextColor();
        return;
      }

      _W_TavTitle_drawItem.call(this, index);
    };

    var _W_TavTitle_selectedTitleId = Window_TavernMedallionTitles.prototype.selectedTitleId;
    Window_TavernMedallionTitles.prototype.selectedTitleId = function() {
      if (this.index() === 0 && this._data && this._data[0] && this._data[0].id === null) {
        return null;
      }
      return _W_TavTitle_selectedTitleId.call(this);
    };

    if (typeof Scene_TavernMedallion !== "undefined") {
      var _Scene_TavernMed_onTitleOk = Scene_TavernMedallion.prototype.onTitleOk;
      Scene_TavernMedallion.prototype.onTitleOk = function() {
        var actor = this.actor();
        var id = this._titleWindow.selectedTitleId();

        if (actor && actor.actorId && actor.actorId() === 1 && id == null) {
          if (actor.clearActiveTavernTitle) {
            actor.clearActiveTavernTitle();
            this.refreshAll();
          }
          this._titleWindow.activate();
          return;
        }

        _Scene_TavernMed_onTitleOk.call(this);
      };
    }
  }

  //--------------------------------------------------------------------------
  // Scrollable Stats Window (Plus)
  //--------------------------------------------------------------------------

  function Window_TavernMedallionStatsPlus() {
    this.initialize.apply(this, arguments);
  }

  Window_TavernMedallionStatsPlus.prototype = Object.create(Window_Base.prototype);
  Window_TavernMedallionStatsPlus.prototype.constructor = Window_TavernMedallionStatsPlus;

  Window_TavernMedallionStatsPlus.prototype.initialize = function(rect) {
    Window_Base.prototype.initialize.call(this, rect.x, rect.y, rect.width, rect.height);
    this._actor = null;
    this._totalHeight = 0;
  };

  Window_TavernMedallionStatsPlus.prototype.setActor = function(actor) {
    if (this._actor !== actor) {
      this._actor = actor;
      this.origin.y = 0;
      this.refresh();
    }
  };

  Window_TavernMedallionStatsPlus.prototype.refresh = function() {
    if (!this._actor) {
      this.contents.clear();
      var innerH0 = this.innerHeight ? this.innerHeight() : (this.height - this.padding * 2);
      this._totalHeight = innerH0;
      this.createContents();
      return;
    }

    var actor = this._actor;
    var baseActor = JsonEx.makeDeepCopy(actor);
    if (baseActor.clearEquipments) {
      baseActor.clearEquipments();
      baseActor.refresh();
    }

    var lh = this.lineHeight();
    var innerH = this.innerHeight ? this.innerHeight() : (this.height - this.padding * 2);

    var total = 0;
    total += lh;        // core header
    total += lh * 8;    // 8 core params
    total += lh / 2;    // gap
    total += lh;        // xparam header
    total += lh * 5;    // xparam rows
    total += lh / 2;    // gap
    total += lh;        // sparam header
    total += lh * 5;    // sparam rows

    this._totalHeight = Math.max(innerH, Math.ceil(total));

    this.createContents();
    this.contents.clear();

    var x0 = 0;
    var x1 = this.contentsWidth() / 2;
    var y  = 0;

    this.changeTextColor(this.systemColor());
    this.drawText("Stat", x0, y, x1 - x0);
    this.drawText("Base", x1 - 80, y, 80, "right");
    this.drawText("With Gear", x1, y, x1 - x0, "right");
    this.resetTextColor();
    y += lh;

    var coreLabels = ["MHP","MMP","ATK","DEF","MAT","MDF","AGI","LUK"];
    var i;
    for (i = 0; i < 8; i++) {
      var baseVal = baseActor.param(i);
      var gearVal = actor.param(i);
      this.drawText(coreLabels[i], x0, y, 100);
      this.drawText(String(baseVal), x1 - 80, y, 80, "right");
      this.drawText(String(gearVal), x1, y, x1 - x0, "right");
      y += lh;
    }

    function pct(v) {
      return (v * 100).toFixed(0) + "%";
    }

    var half = this.contentsWidth() / 2;

    y += lh / 2;
    this.changeTextColor(this.systemColor());
    this.drawText("Extra Params (xparam)", x0, y, this.contentsWidth());
    this.resetTextColor();
    y += lh;

    var xLabels = ["HIT","EVA","CRI","CEV","MEV","MRF","CNT","HRG","MRG","TRG"];
    var r;
    for (r = 0; r < 5; r++) {
      var yRow = y + r * lh;

      var idxL = r;
      var lblL = xLabels[idxL];
      var gvL  = actor.xparam(idxL);
      this.drawText(lblL + " " + pct(gvL), x0,      yRow, half - 4);

      var idxR = r + 5;
      var lblR = xLabels[idxR];
      var gvR  = actor.xparam(idxR);
      this.drawText(lblR + " " + pct(gvR), x0+half, yRow, half - 4);
    }

    y += lh * 5 + lh / 2;
    this.changeTextColor(this.systemColor());
    this.drawText("Special Params (sparam)", x0, y, this.contentsWidth());
    this.resetTextColor();
    y += lh;

    var sLabels = ["TGR","GRD","REC","PHA","MCR","TCR","PDR","MDR","FDR","EXR"];
    var r2;
    for (r2 = 0; r2 < 5; r2++) {
      var yRow2 = y + r2 * lh;

      var sL = r2;
      var slblL = sLabels[sL];
      var svL   = actor.sparam(sL);
      this.drawText(slblL + " " + pct(svL), x0,      yRow2, half - 4);

      var sR = r2 + 5;
      var slblR = sLabels[sR];
      var svR   = actor.sparam(sR);
      this.drawText(slblR + " " + pct(svR), x0+half, yRow2, half - 4);
    }
  };

  Window_TavernMedallionStatsPlus.prototype.contentsHeight = function() {
    if (this._totalHeight) return this._totalHeight;
    return Window_Base.prototype.contentsHeight.call(this);
  };

  Window_TavernMedallionStatsPlus.prototype.setScrollY = function(y) {
    var innerH = this.innerHeight ? this.innerHeight() : (this.height - this.padding * 2);
    var max = Math.max(0, this.contentsHeight() - innerH);
    if (y < 0) y = 0;
    if (y > max) y = max;
    this.origin.y = y;
  };

  Window_TavernMedallionStatsPlus.prototype.update = function() {
    Window_Base.prototype.update.call(this);
    this.processWheel();
  };

  Window_TavernMedallionStatsPlus.prototype.processWheel = function() {
    if (!this.isOpen()) return;
    var dy = TouchInput.wheelY || 0;
    if (dy !== 0) {
      var step = this.lineHeight();
      var y = this.origin.y + dy * step;
      this.setScrollY(y);
    }
  };

  //--------------------------------------------------------------------------
  // Equip info panel + double-tap to Equip
  //--------------------------------------------------------------------------

  function Window_TavernMedallionEquipInfo() {
    this.initialize.apply(this, arguments);
  }

  Window_TavernMedallionEquipInfo.prototype = Object.create(Window_Base.prototype);
  Window_TavernMedallionEquipInfo.prototype.constructor = Window_TavernMedallionEquipInfo;

  Window_TavernMedallionEquipInfo.prototype.initialize = function(rect) {
    Window_Base.prototype.initialize.call(this, rect.x, rect.y, rect.width, rect.height);
    this._actor = null;
    this._item  = null;
  };

  Window_TavernMedallionEquipInfo.prototype.setActor = function(actor) {
    if (this._actor !== actor) {
      this._actor = actor;
      this.refresh();
    }
  };

  Window_TavernMedallionEquipInfo.prototype.setItem = function(item) {
    if (this._item !== item) {
      this._item = item;
      this.refresh();
    }
  };

  Window_TavernMedallionEquipInfo.prototype.refresh = function() {
    this.contents.clear();
    if (!this._actor) return;

    var lh = this.lineHeight();
    var x  = 0;
    var y  = 0;

    if (!this._item) {
      this.changeTextColor(this.systemColor());
      this.drawText("No item selected", x, y, this.contentsWidth());
      this.resetTextColor();
      return;
    }

    var item = this._item;

    this.changeTextColor(this.systemColor());
    this.drawText("Item", x, y, this.contentsWidth());
    this.resetTextColor();
    y += lh;
    this.drawText(item.name, x, y, this.contentsWidth());
    y += lh;

    var typeName = "";
    if (DataManager.isWeapon(item)) {
      typeName = $dataSystem.weaponTypes[item.wtypeId] || "Weapon";
    } else if (DataManager.isArmor(item)) {
      typeName = $dataSystem.armorTypes[item.atypeId] || "Armor";
    }
    if (typeName) {
      this.changeTextColor(this.systemColor());
      this.drawText(typeName, x, y, this.contentsWidth());
      this.resetTextColor();
      y += lh;
    }

    var labels = ["MHP","MMP","ATK","DEF","MAT","MDF","AGI","LUK"];
    var params = item.params || [];
    function signed(v) { return (v >= 0 ? "+" : "") + v; }

    y += lh / 2;
    this.changeTextColor(this.systemColor());
    this.drawText("Param Bonuses", x, y, this.contentsWidth());
    this.resetTextColor();
    y += lh;

    var i;
    for (i = 0; i < 8; i++) {
      var val = params[i] || 0;
      if (val === 0) continue;
      this.drawText(labels[i], x, y, 80);
      this.drawText(signed(val), x + 80, y, this.contentsWidth() - 80, "left");
      y += lh;
    }
  };

  function Window_TavernMedallionEquipPlus() {
    this.initialize.apply(this, arguments);
  }

  Window_TavernMedallionEquipPlus.prototype = Object.create(Window_Selectable.prototype);
  Window_TavernMedallionEquipPlus.prototype.constructor = Window_TavernMedallionEquipPlus;

  Window_TavernMedallionEquipPlus.prototype.initialize = function(rect) {
    this._data = [];
    Window_Selectable.prototype.initialize.call(this, rect.x, rect.y, rect.width, rect.height);
    this._actor = null;
  };

  Window_TavernMedallionEquipPlus.prototype.maxItems = function() {
    var len = this._data ? this._data.length : 0;
    return len + 1; // slots + "See Grimoire"
  };

  Window_TavernMedallionEquipPlus.prototype.setActor = function(actor) {
    if (this._actor !== actor) {
      this._actor = actor;
      this.refresh();
      this.select(0);
    }
  };

  Window_TavernMedallionEquipPlus.prototype.refresh = function() {
    this.contents.clear();
    this._data = [];
    if (!this._actor) return;

    var slots = this._actor.equipSlots();
    var i;
    for (i = 0; i < slots.length; i++) {
      this._data.push(i);
    }
    this.createContents();
    Window_Selectable.prototype.refresh.call(this);
  };

  Window_TavernMedallionEquipPlus.prototype.drawItem = function(index) {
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

  //--------------------------------------------------------------------------
  // Scene_TavernMedallion integration
  //--------------------------------------------------------------------------

  if (typeof Scene_TavernMedallion !== "undefined") {

    // Stats window using adjustable rate
    Scene_TavernMedallion.prototype.createStatsWindow = function() {
      var rect = this.mainAreaRect();
      var hStats = Math.floor(rect.height * STATS_HEIGHT_RATE);
      var statsRect = new Rectangle(rect.x, rect.y, rect.width, hStats);
      this._statsWindow = new Window_TavernMedallionStatsPlus(statsRect);
      this.addWindow(this._statsWindow);
    };

    // Equip windows
    Scene_TavernMedallion.prototype.createEquipWindow = function() {
      var rect = this.mainAreaRect();
      var leftWidth  = Math.floor(rect.width * 0.6);
      var rightWidth = rect.width - leftWidth;

      this._equipWindow = new Window_TavernMedallionEquipPlus(
        new Rectangle(rect.x, rect.y, leftWidth, rect.height)
      );
      this._equipWindow.setHandler("ok",    this.onEquipOk.bind(this));
      this._equipWindow.setHandler("cancel",this.onEquipCancel.bind(this));
      this.addWindow(this._equipWindow);

      this._equipInfoWindow = new Window_TavernMedallionEquipInfo(
        new Rectangle(rect.x + leftWidth, rect.y, rightWidth, rect.height)
      );
      this.addWindow(this._equipInfoWindow);
      this._equipInfoWindow.hide();
    };

    var _Scene_TavernMed_refreshAll = Scene_TavernMedallion.prototype.refreshAll;
    Scene_TavernMedallion.prototype.refreshAll = function() {
      _Scene_TavernMed_refreshAll.call(this);

      // Re-layout stats & titles if both exist, using the adjustable rate
      if (this._statsWindow && this._titleWindow) {
        var rect = this.mainAreaRect();
        var hStats  = Math.floor(rect.height * STATS_HEIGHT_RATE);
        var hTitles = rect.height - hStats;
        this._statsWindow.move(rect.x, rect.y, rect.width, hStats);
        this._titleWindow.move(rect.x, rect.y + hStats, rect.width, hTitles);
        this._statsWindow.refresh();
        this._titleWindow.refresh();
      }

      if (this._equipInfoWindow) {
        this._equipInfoWindow.setActor(this.actor());
        this.updateEquipInfo();
      }
      this._equipOkArmed = false;
      this._lastEquipOkIndex = null;
    };

    var _Scene_TavernMed_updatePageVisibility2 = Scene_TavernMedallion.prototype.updatePageVisibility;
    Scene_TavernMedallion.prototype.updatePageVisibility = function() {
      _Scene_TavernMed_updatePageVisibility2.call(this);
      if (this._equipInfoWindow) {
        if (this._pageIndex === 1) {
          this._equipInfoWindow.show();
          this.updateEquipInfo();
        } else {
          this._equipInfoWindow.hide();
        }
      }
      this._equipOkArmed = false;
      this._lastEquipOkIndex = null;
    };

    var _Scene_TavernMed_updateBase = Scene_TavernMedallion.prototype.update;
    Scene_TavernMedallion.prototype.update = function() {
      _Scene_TavernMed_updateBase.call(this);

      if (this._equipWindow && this._equipWindow.active && this._equipInfoWindow && this._pageIndex === 1) {
        this.updateEquipInfo();
      }
      if (this._pageIndex === 0 && this._statsWindow && this._statsWindow.setScrollY) {
        this.updateStatsScrollPlus();
      }
    };

    Scene_TavernMedallion.prototype.updateEquipInfo = function() {
      if (!this._equipWindow || !this._equipInfoWindow) return;
      var actor = this.actor();
      if (!actor) return;

      var idx = this._equipWindow.index();
      var dataLen = this._equipWindow._data ? this._equipWindow._data.length : 0;
      var item = null;

      if (idx >= 0 && idx < dataLen) {
        var slotId = this._equipWindow._data[idx];
        item = actor.equips()[slotId] || null;
      }

      this._equipInfoWindow.setItem(item);
    };

    Scene_TavernMedallion.prototype.updateStatsScrollPlus = function() {
      var win = this._statsWindow;
      if (!win || !win.setScrollY) return;

      var step = 12;

      if (Input.isPressed("pageup")) {
        win.setScrollY(win.origin.y - step);
      } else if (Input.isPressed("pagedown")) {
        win.setScrollY(win.origin.y + step);
      }
    };

    // Double-tap equip behavior + See Grimoire
    Scene_TavernMedallion.prototype.onEquipOk = function() {
      if (!this._equipWindow) return;

      var idx = this._equipWindow.index();
      var dataLen = this._equipWindow._data ? this._equipWindow._data.length : 0;
      var isGrimoireRow = (idx >= dataLen);

      if (isGrimoireRow) {
        var actor = this.actor();
        $gameParty.setMenuActor(actor);
        SceneManager.push(Scene_Skill);
        this._equipOkArmed = false;
        this._lastEquipOkIndex = null;
        return;
      }

      if (this._equipOkArmed && this._lastEquipOkIndex === idx) {
        $gameParty.setMenuActor(this.actor());
        SceneManager.push(Scene_Equip);
        this._equipOkArmed = false;
        this._lastEquipOkIndex = null;
        return;
      }

      this._lastEquipOkIndex = idx;
      this._equipOkArmed = true;
      if (this._helpWindow) {
        this._helpWindow.setText("W/S: Change Actor  A/D: Page  PgUp/PgDn or Mouse: Scroll  Enter: Confirm / open Equipment.");
      }
      this._equipWindow.activate();
    };

    // Help text
    Scene_TavernMedallion.prototype.updateHelpText = function() {
      if (!this._helpWindow) return;

      if (this._pageIndex === 0) {
        if (this.actor().actorId() === 1) {
          this._helpWindow.setText("W/S: Change Actor  A/D: Page  PgUp/PgDn or Mouse: Scroll  Enter: Select Title");
        } else {
          this._helpWindow.setText("W/S: Change Actor  A/D: Page  PgUp/PgDn or Mouse: Scroll  (Titles view-only)");
        }
      } else {
        this._helpWindow.setText("W/S: Change Actor  A/D: Page  Enter: See Grimoire (double-Enter on slot = Equipment)");
      }
    };
  }

})();