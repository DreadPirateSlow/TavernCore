//=============================================================================
// TavernPlacePreview.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.2 Preview ghost sprite for TavernPlace click placement (shows event under cursor, ABS-safe). 
 * @author Rick + LUCY
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log preview behavior to console.
 *
 * @help
 * ============================================================================
 * TavernPlacePreview.js
 * ============================================================================
 * REQUIREMENTS
 * ------------
 * - Requires: TavernPlaceEvents.js
 * - Load ORDER: After TavernPlaceEvents and after Alpha ABS.
 *
 * WHAT IT DOES
 * ------------
 * When TavernPlace click placement mode is active:
 *
 *   - Shows a translucent "ghost" sprite of the template event under the mouse.
 *   - Uses the template event's first page image (character or tile).
 *   - Follows the cursor in map coordinates.
 *   - Only shows if the tile is within placement range from the player.
 *   - Hides when:
 *       - Click placement mode is off, or
 *       - No valid template, or
 *       - Tile is out of range.
 *
 * ABS COMPAT PATCH
 * ----------------
 * Alpha ABS extends Sprite_Character to call:
 *   this._character.inAAnimMotion()
 *   this._character.inABSMotion()
 *
 * Our preview character subclasses Game_CharacterBase, which normally doesn't
 * have those, so we add safe stubs that just return false.
 *
 * USAGE
 * -----
 * Same plugin commands from TavernPlaceEvents:
 *
 *   TavernPlace StartClick <TitleId> [Range]
 *   TavernPlace CancelClick
 *
 * This plugin just adds the visual ghost when you use that.
 *
 * ============================================================================
 */

var Imported = Imported || {};
Imported.TavernPlacePreview = true;

var TavernPlacePreview = TavernPlacePreview || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernPlacePreview";
  var params = PluginManager.parameters(PLUGIN_NAME);
  var DEBUG_LOGGING = String(params["DebugLogging"] || "false") === "true";

  function dbg() {
    if (!DEBUG_LOGGING) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernPlacePreview]");
    console.log.apply(console, args);
  }

  if (!window.TavernPlace) {
    console.error("TavernPlacePreview: TavernPlaceEvents.js is required and must be above this plugin.");
    return;
  }

  // --------------------------------------------------------------------------
  // Alpha ABS compatibility: stub inAAnimMotion & inABSMotion on Game_CharacterBase
  // --------------------------------------------------------------------------

  if (typeof Game_CharacterBase.prototype.inAAnimMotion !== "function") {
    Game_CharacterBase.prototype.inAAnimMotion = function() {
      return false;
    };
  }

  if (typeof Game_CharacterBase.prototype.inABSMotion !== "function") {
    Game_CharacterBase.prototype.inABSMotion = function() {
      return false;
    };
  }

  //--------------------------------------------------------------------------
  // Internal state
  //--------------------------------------------------------------------------

  TavernPlacePreview._char   = null;   // preview Game_CharacterBase
  TavernPlacePreview._sprite = null;   // Sprite_Character
  TavernPlacePreview._imageData = null; // { tileId, characterName, characterIndex, direction }

  TavernPlacePreview.attach = function(char, sprite) {
    this._char = char;
    this._sprite = sprite;
    if (this._sprite) {
      this._sprite.opacity = 160; // semi-transparent
    }
    this.syncImage();
    this.refreshVisibility();
  };

  TavernPlacePreview.clearTemplate = function() {
    this._imageData = null;
    this.refreshVisibility();
  };

  TavernPlacePreview.setTemplateFromTitleId = function(titleId) {
    var template = TavernPlace.getTemplate
      ? TavernPlace.getTemplate(titleId)
      : null;
    if (!template) {
      dbg("No template for TitleId in preview:", titleId);
      this._imageData = null;
      this.refreshVisibility();
      return;
    }

    var dataEvent = TavernPlace.getTemplateEventData
      ? TavernPlace.getTemplateEventData(template)
      : null;
    if (!dataEvent || !dataEvent.pages || !dataEvent.pages.length) {
      dbg("No dataEvent/pages for TitleId in preview:", titleId);
      this._imageData = null;
      this.refreshVisibility();
      return;
    }

    var page = dataEvent.pages[0];
    var img = page.image || {};

    this._imageData = {
      tileId: img.tileId || 0,
      characterName: img.characterName || "",
      characterIndex: img.characterIndex || 0,
      direction: img.direction || 2
    };

    dbg("Preview template image set:", this._imageData);
    this.syncImage();
    this.refreshVisibility();
  };

  TavernPlacePreview.syncImage = function() {
    if (!this._char || !this._imageData) return;
    var img = this._imageData;

    if (img.tileId && img.tileId > 0) {
      this._char.setTileImage(img.tileId);
    } else {
      this._char.setImage(img.characterName, img.characterIndex);
    }
    this._char.setDirection(img.direction || 2);
  };

  TavernPlacePreview.refreshVisibility = function() {
    if (!this._sprite) return;
    var active = TavernPlace.isClickPlacementActive
      ? TavernPlace.isClickPlacementActive()
      : false;
    var vis = !!(active && this._imageData);
    this._sprite.visible = vis;
  };

  TavernPlacePreview.updatePosition = function() {
    if (!this._char || !this._sprite) return;
    if (!TavernPlace.isClickPlacementActive || !TavernPlace.isClickPlacementActive()) {
      this._sprite.visible = false;
      return;
    }
    if (!this._imageData) {
      this._sprite.visible = false;
      return;
    }
    if (!$gameMap || !$gamePlayer) return;

    var sx = TouchInput.x;
    var sy = TouchInput.y;

    var mx = $gameMap.canvasToMapX(sx);
    var my = $gameMap.canvasToMapY(sy);
    var x = Math.floor(mx);
    var y = Math.floor(my);

    x = x.clamp(0, $gameMap.width() - 1);
    y = y.clamp(0, $gameMap.height() - 1);

    var px = $gamePlayer.x;
    var py = $gamePlayer.y;

    var range = 0;
    if (TavernPlace._clickMode && typeof TavernPlace._clickMode.range === "number") {
      range = TavernPlace._clickMode.range;
    }

    var inRange = true;
    if (range > 0) {
      var dx = Math.abs(x - px);
      var dy = Math.abs(y - py);
      inRange = (Math.max(dx, dy) <= range);
    }

    if (!inRange) {
      this._sprite.visible = false;
      return;
    }

    this._char.locate(x, y);
    this._sprite.visible = true;
  };

  //--------------------------------------------------------------------------
  // Preview character
  //--------------------------------------------------------------------------

  function TavernPlacePreviewCharacter() {
    this.initialize.apply(this, arguments);
  }

  TavernPlacePreviewCharacter.prototype = Object.create(Game_CharacterBase.prototype);
  TavernPlacePreviewCharacter.prototype.constructor = TavernPlacePreviewCharacter;

  TavernPlacePreviewCharacter.prototype.initialize = function() {
    Game_CharacterBase.prototype.initialize.call(this);
  };

  //--------------------------------------------------------------------------
  // Spriteset_Map: create preview sprite
  //--------------------------------------------------------------------------

  var _TPP_Spriteset_Map_createCharacters = Spriteset_Map.prototype.createCharacters;
  Spriteset_Map.prototype.createCharacters = function() {
    _TPP_Spriteset_Map_createCharacters.call(this);
    this.createTavernPlacePreviewSprite();
  };

  Spriteset_Map.prototype.createTavernPlacePreviewSprite = function() {
    this._tavernPlacePreviewChar   = new TavernPlacePreviewCharacter();
    this._tavernPlacePreviewSprite = new Sprite_Character(this._tavernPlacePreviewChar);
    this._tavernPlacePreviewSprite.opacity = 160;
    this._tavernPlacePreviewSprite.visible = false;

    this._tilemap.addChild(this._tavernPlacePreviewSprite);

    TavernPlacePreview.attach(this._tavernPlacePreviewChar, this._tavernPlacePreviewSprite);
  };

  var _TPP_Spriteset_Map_update = Spriteset_Map.prototype.update;
  Spriteset_Map.prototype.update = function() {
    _TPP_Spriteset_Map_update.call(this);
    TavernPlacePreview.updatePosition();
  };

  //--------------------------------------------------------------------------
  // Wrap click placement start/cancel to sync preview
  //--------------------------------------------------------------------------

  var _TPP_startClickPlacement = TavernPlace.startClickPlacement;
  TavernPlace.startClickPlacement = function(titleId, range) {
    _TPP_startClickPlacement.call(TavernPlace, titleId, range);
    if (TavernPlace.isClickPlacementActive && TavernPlace.isClickPlacementActive()) {
      TavernPlacePreview.setTemplateFromTitleId(titleId);
    }
  };

  var _TPP_cancelClickPlacement = TavernPlace.cancelClickPlacement;
  TavernPlace.cancelClickPlacement = function() {
    _TPP_cancelClickPlacement.call(TavernPlace);
    TavernPlacePreview.clearTemplate();
  };

})();