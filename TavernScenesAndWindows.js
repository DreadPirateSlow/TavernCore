//=============================================================================
// TavernScenesAndWindows.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.0 Shared helpers for scenes & windows (safe fittingHeight etc.) for Tavern plugins. 
 * @author Rick + LUCY
 *
 * @help
 * This plugin provides small, safe utility functions for other Tavern plugins
 * to use when calculating window sizes and related layout details.
 *
 * It avoids relying on Scene methods like calcWindowHeight or calling
 * Window_Base.fittingHeight with an invalid 'this' context.
 *
 * USAGE (for scenes / plugins):
 *
 *   // Get a 1-line header height:
 *   var wh = TavernUI.fittingHeight(1);
 *
 *   // Get N lines:
 *   var wh2 = TavernUI.fittingHeight(3);
 *
 * All calculations are based on Window_Base's prototype methods.
 */

var Imported = Imported || {};
Imported.TavernScenesAndWindows = true;

var TavernUI = TavernUI || {};

(function() {
  "use strict";

  // Safely get base line height from Window_Base prototype.
  TavernUI.lineHeight = function() {
    var base = Window_Base.prototype;
    if (typeof base.lineHeight === "function") {
      return base.lineHeight.call(base);
    }
    return 36; // fallback
  };

  // Safely get padding from Window_Base prototype.
  TavernUI.standardPadding = function() {
    var base = Window_Base.prototype;
    if (typeof base.standardPadding === "function") {
      return base.standardPadding.call(base);
    }
    return 18; // fallback
  };

  // Fitting height for a given number of lines.
  TavernUI.fittingHeight = function(numLines) {
    numLines = numLines || 1;
    var lh = this.lineHeight();
    var pad = this.standardPadding();
    return lh * numLines + pad * 2;
  };

  // Small helper for simple 1-line headers, if anyone wants it.
  TavernUI.headerHeight = function(lines) {
    lines = lines || 1;
    return this.fittingHeight(lines);
  };

})();