//=============================================================================
// TavernHud.js
//=============================================================================
/*:
 * @target MV MZ
 * @plugindesc v1.0 HUD for Tavern Rank, Title+Name, extra text/icon elements, and clickable buttons (ABS-friendly). 
 * @author Rick + LUCY
 *
 * @param EnableHUD
 * @text Enable HUD
 * @type boolean
 * @default true
 * @desc Master on/off for this HUD.
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log HUD updates & clicks to console.
 *
 * @param UseABSOnly
 * @text Show Only On ABS Maps
 * @type boolean
 * @default true
 * @desc If true, HUD only appears when Alpha ABS is active. If false, shows on all maps.
 *
 * @param PlayerActorId
 * @text Player Actor ID
 * @type number
 * @min 1
 * @default 1
 * @desc Actor ID treated as the player (for name & title).
 *
 * @param HUD_X
 * @text HUD X
 * @type number
 * @default 0
 * @desc HUD window X position.
 *
 * @param HUD_Y
 * @text HUD Y
 * @type number
 * @default 0
 * @desc HUD window Y position.
 *
 * @param HUD_Width
 * @text HUD Width
 * @type number
 * @default 320
 * @desc HUD window width.
 *
 * @param HUD_Height
 * @text HUD Height
 * @type number
 * @default 96
 * @desc HUD window height.
 *
 * @param HUDOpacity
 * @text HUD Opacity
 * @type number
 * @min 0
 * @max 255
 * @default 192
 * @desc HUD window opacity (0-255).
 *
 * @param FontSize
 * @text Base Font Size
 * @type number
 * @default 20
 * @desc Base font size for HUD text.
 *
 * @param ShowRank
 * @text Show Tavern Rank
 * @type boolean
 * @default true
 * @desc If true, display Tavern Rank on the HUD.
 *
 * @param RankLabelFormat
 * @text Rank Label Format
 * @type string
 * @default Rank: %1
 * @desc %1 = Tavern Rank string (from TavernMedABS if available).
 *
 * @param ShowTitleName
 * @text Show Title + Name
 * @type boolean
 * @default true
 * @desc If true, display Active Title and Actor Name.
 *
 * @param TitleNameFormat
 * @text Title+Name Format
 * @type string
 * @default %1 %2
 * @desc %1 = Active Title, %2 = Actor Name.
 *
 * @param TitleNameYOffset
 * @text Title+Name Y Offset
 * @type number
 * @default 24
 * @desc Vertical offset for the Title+Name line (relative to top of HUD).
 *
 * @param ExtraTextElements
 * @text Extra Text Elements
 * @type struct<HudTextElement>[]
 * @default []
 * @desc Extra text labels you can place on the HUD (can use vars/switches/eval).
 *
 * @param ExtraIconElements
 * @text Extra Icon Elements
 * @type struct<HudIconElement>[]
 * @default []
 * @desc Extra icons you can place on the HUD.
 *
 * @param HudButtons
 * @text HUD Buttons
 * @type struct<HudButton>[]
 * @default []
 * @desc Clickable HUD buttons (e.g. open Medallion, run common event, script, etc).
 *
 * @help
 * ============================================================================
 * TavernHud.js
 * ============================================================================
 * PURPOSE
 * -------
 * Adds a HUD on the map that is friendly to Alpha ABS and the Tavern* ecosystem.
 *
 * Features:
 *   - Shows Tavern Rank (via TavernMedABS if present).
 *   - Shows Active Title + Player Name.
 *   - Extra text elements:
 *       - Static strings
 *       - From variables
 *       - Switch-based text (on/off)
 *       - Eval script returning a string
 *   - Extra icon elements:
 *       - Uses system IconSet iconIndex
 *       - Visibility controlled by switch or eval
 *   - Clickable buttons:
 *       - Open a scene (e.g. Scene_TavernMedallion)
 *       - Run a common event
 *       - Run a script
 *
 * All of this is configured via plugin parameters, no patching needed.
 *
 * --------------------------------------------------------------------------
 * RANK & TITLE SOURCE
 * --------------------------------------------------------------------------
 * If the plugin TavernABS_MedallionBridge (TavernMedABS) is present,
 * this HUD will use:
 *
 *   TavernMedABS.getRank()
 *   TavernMedABS.getActiveTitleName(actorId)
 *
 * Otherwise, it just shows empty rank/title.
 *
 * Actor name is read from:
 *   $gameActors.actor(PlayerActorId).name()
 *
 * --------------------------------------------------------------------------
 * EXTRA TEXT ELEMENTS
 * --------------------------------------------------------------------------
 * ExtraTextElements (struct<HudTextElement>):
 *
 *   - Each entry has:
 *       Enabled, X, Y, FontSize, Align, Mode, etc.
 *
 *   Modes:
 *     "string"   -> Uses the Text field literally.
 *     "variable" -> Reads a game variable and converts to string.
 *     "switch"   -> If switch is ON, shows SwitchOnText, else SwitchOffText.
 *     "script"   -> Evaluates EvalScript (must return a string).
 *
 * Coordinates are inside the HUD window (content area), so tweak HUD_X/Y and
 * HUD_Width/Height for positioning.
 *
 * --------------------------------------------------------------------------
 * EXTRA ICON ELEMENTS
 * --------------------------------------------------------------------------
 * ExtraIconElements (struct<HudIconElement>):
 *
 *   - Each entry:
 *       Enabled, X, Y, IconIndex, VisibleMode, SwitchId, EvalScript
 *
 *   VisibleMode:
 *     "always" -> Always visible.
 *     "switch" -> Visible only if the switch is ON.
 *     "script" -> EvalScript should return true/false for visibility.
 *
 * Icons are drawn via the standard IconSet.
 *
 * --------------------------------------------------------------------------
 * HUD BUTTONS
 * --------------------------------------------------------------------------
 * HudButtons (struct<HudButton>):
 *
 *   - Each entry:
 *       Enabled, X, Y, Width, Height, Label, IconIndex,
 *       ActionType, SceneName, CommonEventId, EvalScript
 *
 *   ActionType:
 *     "scene":
 *        - SceneName should be something like "Scene_TavernMedallion".
 *        - On click, if window[SceneName] is a function, SceneManager.push it.
 *
 *     "commonEvent":
 *        - CommonEventId is reserved via $gameTemp.reserveCommonEvent(id).
 *
 *     "script":
 *        - EvalScript is evaluated on click.
 *
 * Buttons are clickable with mouse/touch on Scene_Map.
 *
 * For a Medallion button example:
 *   - Title:       "Medallion"
 *   - X/Y/Width/Height: as you like
 *   - Label: "Med"
 *   - ActionType: "scene"
 *   - SceneName: "Scene_TavernMedallion"
 *
 * --------------------------------------------------------------------------
 * SHOW ONLY ON ABS MAPS (OPTIONAL)
 * --------------------------------------------------------------------------
 * If UseABSOnly = true:
 *   - HUD only shows if AlphaABS.isABS() or $gameMap.isABS() is true.
 *
 * If you want to use this HUD in a non-ABS project, set UseABSOnly = false.
 *
 * --------------------------------------------------------------------------
 * PLUGIN ORDER
 * --------------------------------------------------------------------------
 * Recommended order:
 *
 *   1) Alpha ABS
 *   2) TavernCore
 *   3) TavernMedallion / TavernMedallionPlus
 *   4) TavernABS_MedallionBridge (for Rank & Title)
 *   5) TavernHud   <-- THIS
 *
 * If Medallion plugins aren't present, HUD still works but rank/title will be blank.
 *
 * --------------------------------------------------------------------------
 * PLUGIN COMMANDS (MV)
 * --------------------------------------------------------------------------
 *   TavernHud Show
 *     - Forces HUD visible (subject to UseABSOnly).
 *
 *   TavernHud Hide
 *     - Forces HUD hidden.
 *
 *   TavernHud Refresh
 *     - Rebuilds HUD contents next frame.
 *
 * Commands are case-insensitive.
 *
 * ============================================================================
 */

 /*~struct~HudTextElement:
  * @param Id
  * @text Element ID
  * @type string
  * @default Text1
  * @desc Label for your own sanity.
  *
  * @param Enabled
  * @text Enabled
  * @type boolean
  * @default true
  * @desc If false, this text element is ignored.
  *
  * @param X
  * @text X
  * @type number
  * @default 0
  * @desc X position inside the HUD contents.
  *
  * @param Y
  * @text Y
  * @type number
  * @default 48
  * @desc Y position inside the HUD contents.
  *
  * @param Align
  * @text Alignment
  * @type select
  * @option left
  * @option center
  * @option right
  * @default left
  * @desc Text alignment.
  *
  * @param FontSize
  * @text Font Size
  * @type number
  * @default 18
  * @desc Font size for this text element. 0 = use base font size.
  *
  * @param Mode
  * @text Mode
  * @type select
  * @option string
  * @option variable
  * @option switch
  * @option script
  * @default string
  * @desc How to determine the text.
  *
  * @param Text
  * @text Text (String mode)
  * @type string
  * @default Extra
  * @desc Literal text used if Mode = string.
  *
  * @param VariableId
  * @text Variable ID (Variable mode)
  * @type variable
  * @default 0
  * @desc Game variable to show if Mode = variable.
  *
  * @param SwitchId
  * @text Switch ID (Switch mode)
  * @type switch
  * @default 0
  * @desc Switch to check if Mode = switch.
  *
  * @param SwitchOnText
  * @text Switch ON Text
  * @type string
  * @default ON
  * @desc Text shown if switch is ON.
  *
  * @param SwitchOffText
  * @text Switch OFF Text
  * @type string
  * @default OFF
  * @desc Text shown if switch is OFF.
  *
  * @param EvalScript
  * @text Eval Script (Script mode)
  * @type note
  * @default ""
  * @desc JavaScript that should return a string. Mode must be "script".
  */

 /*~struct~HudIconElement:
  * @param Id
  * @text Icon ID
  * @type string
  * @default Icon1
  * @desc Label for your own sanity.
  *
  * @param Enabled
  * @text Enabled
  * @type boolean
  * @default true
  * @desc If false, this icon element is ignored.
  *
  * @param X
  * @text X
  * @type number
  * @default 0
  * @desc X position inside the HUD contents.
  *
  * @param Y
  * @text Y
  * @type number
  * @default 24
  * @desc Y position inside the HUD contents.
  *
  * @param IconIndex
  * @text Icon Index
  * @type number
  * @default 0
  * @desc Icon index from the system IconSet.
  *
  * @param VisibleMode
  * @text Visible Mode
  * @type select
  * @option always
  * @option switch
  * @option script
  * @default always
  * @desc Control icon visibility.
  *
  * @param SwitchId
  * @text Switch ID (Switch mode)
  * @type switch
  * @default 0
  * @desc Switch to check if VisibleMode = switch.
  *
  * @param EvalScript
  * @text Eval Script (Script mode)
  * @type note
  * @default ""
  * @desc JavaScript that should return true/false. VisibleMode must be "script".
  */

 /*~struct~HudButton:
  * @param Id
  * @text Button ID
  * @type string
  * @default Button1
  * @desc Label for your own sanity.
  *
  * @param Enabled
  * @text Enabled
  * @type boolean
  * @default true
  * @desc If false, this button is ignored.
  *
  * @param X
  * @text X
  * @type number
  * @default 240
  * @desc X position inside the HUD contents.
  *
  * @param Y
  * @text Y
  * @type number
  * @default 0
  * @desc Y position inside the HUD contents.
  *
  * @param Width
  * @text Width
  * @type number
  * @default 72
  * @desc Button width (in pixels).
  *
  * @param Height
  * @text Height
  * @type number
  * @default 24
  * @desc Button height (in pixels).
  *
  * @param Label
  * @text Label
  * @type string
  * @default Med
  * @desc Text label drawn inside the button.
  *
  * @param IconIndex
  * @text Icon Index (optional)
  * @type number
  * @default -1
  * @desc Icon index to draw left of label (-1 = none).
  *
  * @param ActionType
  * @text Action Type
  * @type select
  * @option scene
  * @option commonEvent
  * @option script
  * @default scene
  * @desc What happens when the button is clicked.
  *
  * @param SceneName
  * @text Scene Name (Scene action)
  * @type string
  * @default Scene_TavernMedallion
  * @desc Global scene constructor name, e.g. Scene_TavernMedallion.
  *
  * @param CommonEventId
  * @text Common Event ID
  * @type common_event
  * @default 0
  * @desc Common event to reserve if ActionType = commonEvent.
  *
  * @param EvalScript
  * @text Eval Script (Script action)
  * @type note
  * @default ""
  * @desc JavaScript to eval when ActionType = script.
  */

var Imported = Imported || {};
Imported.TavernHud = true;

var TavernHud = window.TavernHud || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernHud";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var ENABLE_HUD   = String(params["EnableHUD"] || "true") === "true";
  var DEBUG_LOG    = String(params["DebugLogging"] || "false") === "true";
  var USE_ABS_ONLY = String(params["UseABSOnly"] || "true") === "true";

  var PLAYER_ACTOR_ID = Number(params["PlayerActorId"] || 1) || 1;

  var HUD_X      = Number(params["HUD_X"] || 0);
  var HUD_Y      = Number(params["HUD_Y"] || 0);
  var HUD_WIDTH  = Number(params["HUD_Width"] || 320);
  var HUD_HEIGHT = Number(params["HUD_Height"] || 96);
  var HUD_OPACITY= Number(params["HUDOpacity"] || 192);

  var BASE_FONT_SIZE = Number(params["FontSize"] || 20) || 20;

  var SHOW_RANK      = String(params["ShowRank"] || "true") === "true";
  var RANK_FORMAT    = String(params["RankLabelFormat"] || "Rank: %1");

  var SHOW_TITLENAME = String(params["ShowTitleName"] || "true") === "true";
  var TITLE_NAME_FMT = String(params["TitleNameFormat"] || "%1 %2");
  var TITLE_NAME_YOF = Number(params["TitleNameYOffset"] || 24);

  function dbg() {
    if (!DEBUG_LOG) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernHud]");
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

  // Parse array-style parameters safely
  function parseStructArray(param) {
    if (!param) return [];
    var raw;
    try {
      raw = JSON.parse(param);
    } catch (e) {
      return [];
    }
    if (!Array.isArray(raw)) return [];
    return raw.map(function(e) {
      if (!e) return null;
      try {
        return JSON.parse(e);
      } catch (e2) {
        return null;
      }
    }).filter(function(e) { return !!e; });
  }

  var TEXT_ELEMENTS = parseStructArray(params["ExtraTextElements"]);
  var ICON_ELEMENTS = parseStructArray(params["ExtraIconElements"]);
  var BUTTON_DEFS   = parseStructArray(params["HudButtons"]);

  //--------------------------------------------------------------------------
  // Rank & Title helpers (using TavernMedABS if available)
  //--------------------------------------------------------------------------

  function getTavernRank() {
    try {
      if (window.TavernMedABS && typeof TavernMedABS.getRank === "function") {
        return String(TavernMedABS.getRank() || "");
      }
    } catch (e) {
      console.error(e);
    }
    return "";
  }

  function getActiveTitleName(actorId) {
    actorId = actorId || PLAYER_ACTOR_ID;
    try {
      if (window.TavernMedABS && typeof TavernMedABS.getActiveTitleName === "function") {
        return String(TavernMedABS.getActiveTitleName(actorId) || "");
      }
    } catch (e) {
      console.error(e);
    }
    return "";
  }

  function getActorName(actorId) {
    actorId = actorId || PLAYER_ACTOR_ID;
    try {
      if (window.$gameActors && $gameActors.actor) {
        var a = $gameActors.actor(actorId);
        if (a) return String(a.name());
      }
    } catch (e) {
      console.error(e);
    }
    return "";
  }

  //--------------------------------------------------------------------------
  // Window_TavernHud
  //--------------------------------------------------------------------------

  function Window_TavernHud() {
    this.initialize.apply(this, arguments);
  }

  Window_TavernHud.prototype = Object.create(Window_Base.prototype);
  Window_TavernHud.prototype.constructor = Window_TavernHud;

  Window_TavernHud.prototype.initialize = function() {
    var rect = new Rectangle(HUD_X, HUD_Y, HUD_WIDTH, HUD_HEIGHT);
    Window_Base.prototype.initialize.call(this, rect);
    this.opacity = HUD_OPACITY;
    this._forcedVisible = true;
    this._buttonRects = [];
    this.refresh();
  };

  Window_TavernHud.prototype.standardFontSize = function() {
    return BASE_FONT_SIZE;
  };

  Window_TavernHud.prototype.update = function() {
    Window_Base.prototype.update.call(this);

    // Visibility handling
    var visible = ENABLE_HUD && this._forcedVisible;
    if (USE_ABS_ONLY && !isABSActive()) {
      visible = false;
    }
    this.visible = visible;

    // Always refresh when visible; it's cheap enough.
    if (this.visible) {
      this.refresh();
      this.updateClick();
    }
  };

  Window_TavernHud.prototype.refresh = function() {
    this.contents.clear();
    this._buttonRects = [];

    if (!this.visible) return;

    this.resetFontSettings();

    var lineY = 0;

    // Rank
    if (SHOW_RANK) {
      var rank = getTavernRank();
      var rankText = RANK_FORMAT.replace("%1", rank || "");
      this.drawText(rankText, 0, lineY, this.contentsWidth(), "left");
      lineY += this.lineHeight();
    }

    // Title + Name
    if (SHOW_TITLENAME) {
      var titleName = getActiveTitleName(PLAYER_ACTOR_ID);
      var actorName = getActorName(PLAYER_ACTOR_ID);
      var tn = TITLE_NAME_FMT
        .replace("%1", titleName || "")
        .replace("%2", actorName || "");
      this.drawText(tn, 0, TITLE_NAME_YOF, this.contentsWidth(), "left");
    }

    // Extra Text elements
    this.drawExtraTextElements();

    // Extra Icons
    this.drawExtraIconElements();

    // Buttons
    this.drawButtons();
  };

  Window_TavernHud.prototype.drawExtraTextElements = function() {
    var cw = this.contentsWidth();

    for (var i = 0; i < TEXT_ELEMENTS.length; i++) {
      var e = TEXT_ELEMENTS[i];
      if (!e.Enabled || String(e.Enabled) === "false") continue;

      var mode = String(e.Mode || "string");
      var text = "";

      try {
        if (mode === "string") {
          text = String(e.Text || "");
        } else if (mode === "variable") {
          var varId = Number(e.VariableId || 0);
          if (varId > 0 && $gameVariables) {
            text = String($gameVariables.value(varId));
          }
        } else if (mode === "switch") {
          var swId = Number(e.SwitchId || 0);
          var onT = String(e.SwitchOnText || "ON");
          var offT = String(e.SwitchOffText || "OFF");
          if (swId > 0 && $gameSwitches) {
            text = $gameSwitches.value(swId) ? onT : offT;
          } else {
            text = offT;
          }
        } else if (mode === "script") {
          var code = String(e.EvalScript || "");
          if (code.trim().length > 0) {
            /* jshint evil:true */
            var result = eval(code);
            if (result != null) {
              text = String(result);
            }
          }
        }
      } catch (err) {
        console.error("TavernHud: error evaluating text element script", err);
      }

      if (!text) continue;

      var x = Number(e.X || 0);
      var y = Number(e.Y || 0);
      var fs = Number(e.FontSize || 0) || BASE_FONT_SIZE;
      var align = String(e.Align || "left");

      this.contents.fontSize = fs;
      this.drawText(text, x, y, cw - x, align);
      this.contents.fontSize = BASE_FONT_SIZE;
    }
  };

  Window_TavernHud.prototype.evalBooleanScript = function(code) {
    if (!code) return false;
    try {
      /* jshint evil:true */
      var r = eval(String(code));
      return !!r;
    } catch (e) {
      console.error("TavernHud: error evaluating boolean script", e);
      return false;
    }
  };

  Window_TavernHud.prototype.drawExtraIconElements = function() {
    for (var i = 0; i < ICON_ELEMENTS.length; i++) {
      var e = ICON_ELEMENTS[i];
      if (!e.Enabled || String(e.Enabled) === "false") continue;

      var visMode = String(e.VisibleMode || "always");
      var visible = true;

      if (visMode === "switch") {
        var swId = Number(e.SwitchId || 0);
        visible = (swId > 0 && $gameSwitches) ? $gameSwitches.value(swId) : false;
      } else if (visMode === "script") {
        visible = this.evalBooleanScript(e.EvalScript || "");
      }

      if (!visible) continue;

      var iconIndex = Number(e.IconIndex || 0);
      if (iconIndex < 0) continue;

      var x = Number(e.X || 0);
      var y = Number(e.Y || 0);
      this.drawIcon(iconIndex, x, y);
    }
  };

  Window_TavernHud.prototype.drawButtons = function() {
    var pad = this.standardPadding();
    var ctx = this.contents;
    this._buttonRects = [];

    for (var i = 0; i < BUTTON_DEFS.length; i++) {
      var b = BUTTON_DEFS[i];
      if (!b.Enabled || String(b.Enabled) === "false") continue;

      var x = Number(b.X || 0);
      var y = Number(b.Y || 0);
      var w = Number(b.Width || 72);
      var h = Number(b.Height || 24);
      var label = String(b.Label || "");
      var iconIndex = Number(b.IconIndex || -1);
      var actionType = String(b.ActionType || "scene");
      var sceneName = String(b.SceneName || "Scene_TavernMedallion");
      var commonEventId = Number(b.CommonEventId || 0);
      var evalScript = String(b.EvalScript || "");

      // Store rect for click detection (content coordinates)
      this._buttonRects.push({
        x: x,
        y: y,
        width: w,
        height: h,
        actionType: actionType,
        sceneName: sceneName,
        commonEventId: commonEventId,
        evalScript: evalScript
      });

      // Draw button box
      ctx.paintOpacity = 160;
      ctx.fillRect(x, y, w, h, this.normalColor());
      ctx.paintOpacity = 255;
      this.drawRectFrame(x, y, w, h);

      // Draw icon + label
      var textX = x + 4;
      var textY = y + 2;
      if (iconIndex >= 0) {
        this.drawIcon(iconIndex, textX, textY);
        textX += Window_Base._iconWidth + 2;
      }
      this.contents.fontSize = BASE_FONT_SIZE - 2;
      this.drawText(label, textX, y, w - (textX - x), "left");
      this.contents.fontSize = BASE_FONT_SIZE;
    }
  };

  Window_TavernHud.prototype.drawRectFrame = function(x, y, w, h) {
    var ctx = this.contents;
    var c = this.textColor(0);
    ctx.paintOpacity = 255;
    ctx.fillRect(x, y, w, 1, c);
    ctx.fillRect(x, y + h - 1, w, 1, c);
    ctx.fillRect(x, y, 1, h, c);
    ctx.fillRect(x + w - 1, y, 1, h, c);
  };

  Window_TavernHud.prototype.updateClick = function() {
    if (!this.visible) return;
    if (!TouchInput.isTriggered()) return;

    var sx = TouchInput.x;
    var sy = TouchInput.y;

    // Check if inside window frame
    if (!this.isInsideWindow(sx, sy)) return;

    // Convert to content coordinates
    var localX = sx - this.x - this.standardPadding();
    var localY = sy - this.y - this.standardPadding();

    this.processClick(localX, localY);
  };

  Window_TavernHud.prototype.isInsideWindow = function(x, y) {
    return (
      x >= this.x &&
      y >= this.y &&
      x < this.x + this.width &&
      y < this.y + this.height
    );
  };

  Window_TavernHud.prototype.processClick = function(cx, cy) {
    for (var i = 0; i < this._buttonRects.length; i++) {
      var r = this._buttonRects[i];
      if (
        cx >= r.x && cx < r.x + r.width &&
        cy >= r.y && cy < r.y + r.height
      ) {
        this.runButtonAction(r);
        return;
      }
    }
  };

  Window_TavernHud.prototype.runButtonAction = function(r) {
    dbg("Button clicked, action:", r.actionType, r);

    var type = r.actionType;

    if (type === "scene") {
      var name = r.sceneName || "Scene_TavernMedallion";
      var ctor = window[name];
      if (typeof ctor === "function") {
        SceneManager.push(ctor);
      } else {
        console.error("TavernHud: Scene not found:", name);
      }

    } else if (type === "commonEvent") {
      var id = Number(r.commonEventId || 0);
      if (id > 0 && $gameTemp && $gameTemp.reserveCommonEvent) {
        $gameTemp.reserveCommonEvent(id);
      } else {
        console.error("TavernHud: invalid CommonEventId:", id);
      }

    } else if (type === "script") {
      var code = r.evalScript || "";
      if (code.trim().length > 0) {
        try {
          /* jshint evil:true */
          eval(code);
        } catch (e) {
          console.error("TavernHud: error running button script", e);
        }
      }
    }
  };

  // Allow external control via plugin commands
  Window_TavernHud.prototype.setForcedVisible = function(flag) {
    this._forcedVisible = !!flag;
  };

  //--------------------------------------------------------------------------
  // Scene_Map hooks
  //--------------------------------------------------------------------------

  var _TavernHud_Scene_Map_createAllWindows = Scene_Map.prototype.createAllWindows;
  Scene_Map.prototype.createAllWindows = function() {
    _TavernHud_Scene_Map_createAllWindows.call(this);
    this.createTavernHudWindow();
  };

  Scene_Map.prototype.createTavernHudWindow = function() {
    this._tavernHudWindow = new Window_TavernHud();
    this.addWindow(this._tavernHudWindow);
  };

  //--------------------------------------------------------------------------
  // Plugin Commands
  //--------------------------------------------------------------------------

  var _TavernHud_Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _TavernHud_Game_Interpreter_pluginCommand.call(this, command, args);

    if (!command) return;
    var cmd = command.toLowerCase();
    if (cmd !== "tavernhud") return;

    var sub = (args[0] || "").toLowerCase();
    if (sub === "show") {
      if (SceneManager._scene && SceneManager._scene._tavernHudWindow) {
        SceneManager._scene._tavernHudWindow.setForcedVisible(true);
      }
    } else if (sub === "hide") {
      if (SceneManager._scene && SceneManager._scene._tavernHudWindow) {
        SceneManager._scene._tavernHudWindow.setForcedVisible(false);
      }
    } else if (sub === "refresh") {
      if (SceneManager._scene && SceneManager._scene._tavernHudWindow) {
        SceneManager._scene._tavernHudWindow.refresh();
      }
    }
  };

})();