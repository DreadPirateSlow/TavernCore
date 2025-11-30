//=============================================================================
// TavernEventSafety.js
//=============================================================================
/*:
 * @target MV
 * @plugindesc v1.1 Safety wrapper for dynamic events so missing dataMap entries don't crash the engine. 
 * @author Rick + LUCY
 *
 * @help
 * Put this plugin BELOW all event/dynamic systems:
 *   - Alpha ABS
 *   - PKD_PocketEvents
 *   - TavernPlaceEvents
 *   - TavernPlacePreview
 *   - TavernPlaceRegions
 *
 * What it does:
 *   If a Game_Event's data entry in $dataMap.events[eventId] is missing,
 *   this plugin returns a stub event with an empty pages array instead of
 *   letting the engine crash on event().pages access.
 *
 * It does NOT:
 *   - Touch Game_Map.refresh
 *   - Spawn or remove any events
 *   - Interfere with TavernPlace rebuild logic
 */

var Imported = Imported || {};
Imported.TavernEventSafety = true;

(function() {
  "use strict";

  // Keep original behavior as long as it returns something valid.
  var _TES_Game_Event_event = Game_Event.prototype.event;

  Game_Event.prototype.event = function() {
    var ev = _TES_Game_Event_event.call(this);

    if (ev) return ev;

    // If there's no underlying data event, return a harmless stub.
    // This prevents crashes in findProperPageIndex() and others.
    if (!this._tavernEventStub) {
      this._tavernEventStub = {
        id: this._eventId || 0,
        name: "",
        note: "",
        pages: []
      };
    }
    return this._tavernEventStub;
  };

})();