/*:
 * @plugindesc v1.0 - Bridge: YEP_AttachAugments spell pages -> real skills (for ABS etc.)
 * @author You
 *
 * @help
 * REQUIREMENTS:
 *   - YEP_ItemCore
 *   - YEP_X_AttachAugments
 *
 * PURPOSE:
 *   Make Alpha ABS (and anything else) actually see skills granted by
 *   spellbook "pages" that are implemented as Yanfly augments.
 *
 *   Any augment item (item/weapon/armor) with:
 *
 *     <SpellPageSkill: X>
 *
 *   will grant skill X to the actor while that augment is ATTACHED to one of
 *   the actor's EQUIPPED items. When detached/removed, the skill is forgotten.
 *
 * IMPORTANT:
 *   - Skills are only granted/removed when the augment is attached to an
 *     EQUIPPED spellbook/weapon/armor, because this plugin only checks
 *     augments on the actor's current equips.
 *   - Pages just sitting in inventory do NOTHING.
 *   - For these page augments, do NOT also use "Add Skill: X" in the
 *     augment effects, or you'll end up mixing item-based traits and
 *     actor-based skills redundantly.
 */

(function() {
  "use strict";

  // -------------------------------------------------------------------------
  // Safety check
  // -------------------------------------------------------------------------
  if (!window.Imported || !Imported.YEP_X_AttachAugments) {
    console.error("SpellbookPageABSBridge: YEP_X_AttachAugments not found. Bridge disabled.");
    return;
  }

  // -------------------------------------------------------------------------
  // Config: tag for page skills
  // -------------------------------------------------------------------------
  var SPELL_PAGE_TAG = /<SpellPageSkill:\s*(\d+)\s*>/ig;

  function spellPageSkillIdsFromObject(obj) {
    if (!obj || !obj.note) return [];
    var result = [];
    var note = obj.note;
    var match;
    SPELL_PAGE_TAG.lastIndex = 0; // reset regex

    while ((match = SPELL_PAGE_TAG.exec(note)) !== null) {
      var id = Number(match[1] || 0);
      if (id > 0 && result.indexOf(id) < 0) {
        result.push(id);
      }
    }
    return result;
  }

  // -------------------------------------------------------------------------
  // Collect page-based skills from all equipped augments
  // -------------------------------------------------------------------------
  function collectEquippedPageSkills(actor) {
    var skills = [];

    actor.equips().forEach(function(equip) {
      if (!equip) return;

      // Make sure augment arrays exist on this equip
      ItemManager.checkAugmentSlots(equip);

      if (!equip.augmentSlotItems || !equip.augmentSlotItems.length) return;

      for (var i = 0; i < equip.augmentSlotItems.length; i++) {
        var augItem = ItemManager.augmentInSlot(equip, i);
        if (!augItem) continue;

        var ids = spellPageSkillIdsFromObject(augItem);
        ids.forEach(function(id) {
          if (skills.indexOf(id) < 0) {
            skills.push(id);
          }
        });
      }
    });

    return skills;
  }

  // -------------------------------------------------------------------------
  // Hook Game_Actor.refresh to sync page-based skills
  // -------------------------------------------------------------------------
  var _Game_Actor_refresh = Game_Actor.prototype.refresh;
  Game_Actor.prototype.refresh = function() {
    _Game_Actor_refresh.call(this);
    this.refreshSpellPageSkills();
  };

  Game_Actor.prototype.refreshSpellPageSkills = function() {
    // Previous set of page-granted skills
    this._spellPageSkills = this._spellPageSkills || [];
    var previous = this._spellPageSkills.slice();

    // New set based on currently attached augments
    var current = collectEquippedPageSkills(this);

    // Learn newly added page skills
    for (var i = 0; i < current.length; i++) {
      var skillId = current[i];
      if (previous.indexOf(skillId) < 0) {
        // Only learn if not already learned; keeps list clean
        if (!this.isLearnedSkill(skillId)) {
          this.learnSkill(skillId);
        }
      }
    }

    // Forget skills for pages that are no longer attached
    for (var j = 0; j < previous.length; j++) {
      var oldId = previous[j];
      if (current.indexOf(oldId) < 0) {
        // This assumes these skills are only used for pages.
        // If you re-use skill IDs for other things, that's on you.
        this.forgetSkill(oldId);
      }
    }

    this._spellPageSkills = current;
  };

})();