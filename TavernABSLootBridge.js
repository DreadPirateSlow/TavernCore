//=============================================================================
// TavernABSLootBridge.js
//=============================================================================
/*:
 * @target MV MZ
 * @plugindesc v1.1 Alpha ABS enemy deaths ? TavernLoot (inline <TavernLoot> blocks & table tags) via TavernCore. 
 * @author Rick + LUCY
 *
 * @param EnableBridge
 * @text Enable Bridge
 * @type boolean
 * @default true
 * @desc Master on/off for this loot bridge.
 *
 * @param DebugLogging
 * @text Debug Logging
 * @type boolean
 * @default false
 * @desc Log when ABS enemies trigger loot rolls and what is called.
 *
 * @param UseInlineBlocks
 * @text Use <TavernLoot> Blocks
 * @type boolean
 * @default true
 * @desc If true, enemy notes with <TavernLoot>...</TavernLoot> are processed via loot.rolltext.
 *
 * @param UseEnemyNoteTag
 * @text Use <TavernLootTable: Name>
 * @type boolean
 * @default true
 * @desc If true, uses enemy meta/note tag <TavernLootTable: Name> as a table name when no inline block is found.
 *
 * @param NoteTagKey
 * @text NoteTag Key
 * @type string
 * @default TavernLootTable
 * @desc Key for enemy.meta[...] AND <Key: Name> note tag. Default: TavernLootTable
 *
 * @param UseDefaultIfNoTag
 * @text Use Default If No Tag
 * @type boolean
 * @default false
 * @desc If true and enemy has no table tag and no inline block, use DefaultLootTableName instead (if non-empty).
 *
 * @param DefaultLootTableName
 * @text Default Loot Table Name
 * @type string
 * @default 
 * @desc Optional fallback loot table when an ABS enemy dies with no note block or enemy table tag.
 *
 * @help
 * ============================================================================
 * TavernABSLootBridge.js
 * ============================================================================
 * PURPOSE
 * -------
 * When an enemy dies on an Alpha ABS map, this plugin:
 *
 *   1) Optionally looks for inline <TavernLoot>...</TavernLoot> blocks in the
 *      enemy's note and calls:
 *
 *        TavernCore.exec("loot", "rolltext", ctx, [enemy.note]);
 *
 *   2) If no inline block is present (or UseInlineBlocks = false), it can:
 *        - Look for <TavernLootTable: Name> on the enemy and call:
 *
 *            TavernCore.exec("loot", "rolltable", ctx, [Name]);
 *
 *        - Or, if enabled, use a default loot table name.
 *
 * It does NOT:
 *   - Change TavernLoot internals.
 *   - Change ABS's own reward systems.
 *   - Touch your existing event-based loot calls.
 *
 * --------------------------------------------------------------------------
 * INLINE LOOT IN ENEMY NOTES
 * --------------------------------------------------------------------------
 * With your updated TavernLoot, you can put this directly in enemy notes:
 *
 *   <TavernLoot>
 *   chance: 1/2
 *   item: 1
 *   gold: +50
 *   </TavernLoot>
 *
 * Or:
 *
 *   <TavernLoot: GoblinCache>
 *   chance: 1/3
 *   item: 5
 *   </TavernLoot>
 *
 * On ABS enemy death, this bridge will:
 *
 *   - Detect any <TavernLoot...> block in enemy.note (if UseInlineBlocks = true)
 *   - Call:
 *       TavernCore.exec("loot", "rolltext", ctx, [enemy.note]);
 *   - TavernLoot then parses those blocks and rewards loot.
 *
 * If NO <TavernLoot> block exists, it falls back to table tags / default.
 *
 * --------------------------------------------------------------------------
 * TABLE TAGS (OPTIONAL FALLBACK)
 * --------------------------------------------------------------------------
 * If UseEnemyNoteTag = true, you can also tag an enemy with:
 *
 *   <TavernLootTable: GoblinCache>
 *
 * This is read from either:
 *   - enemy.meta[NoteTagKey]
 *   - or a regex on the note text
 *
 * If no inline <TavernLoot> block is found, the bridge will:
 *
 *   - Use the table name (e.g. GoblinCache)
 *   - Call:
 *       TavernCore.exec("loot", "rolltable", ctx, ["GoblinCache"]);
 *
 * If no table tag is found and UseDefaultIfNoTag = true and
 * DefaultLootTableName is non-empty, that name is used instead.
 *
 * --------------------------------------------------------------------------
 * WHEN DOES IT RUN?
 * --------------------------------------------------------------------------
 * The plugin hooks Game_Battler.prototype.die and filters down to:
 *
 *   - Only enemies (this.isEnemy())
 *   - Only when in ABS context:
 *        AlphaABS.isABS() if available,
 *        otherwise $gameMap.isABS() if defined.
 *
 * It also marks each enemy battler with _tavernABS_LootDone so it only
 * triggers once per enemy.
 *
 * --------------------------------------------------------------------------
 * REQUIREMENTS & ORDER
 * --------------------------------------------------------------------------
 * 1) Alpha ABS (Alpha_ABS_build.js)
 * 2) TavernCore
 * 3) TavernLoot (the patched one with rolltext & extractLootBlocksFromText)
 * 4) (Optional) TavernABSCoreBridge
 * 5) TavernABSLootBridge   <-- THIS PLUGIN
 *
 * If TavernCore or the "loot" module is missing, this bridge simply logs an
 * error and does nothing.
 *
 * --------------------------------------------------------------------------
 * PLUGIN COMMANDS (MV)
 * --------------------------------------------------------------------------
 *   TavernABSLoot Enable
 *     - Enables the bridge at runtime.
 *
 *   TavernABSLoot Disable
 *     - Disables the bridge at runtime (no loot from ABS deaths).
 *
 *   TavernABSLoot Test <TableName>
 *     - Immediately calls TavernLoot rolltable via TavernCore:
 *         TavernCore.exec("loot", "rolltable", $gameMap._interpreter, [TableName]);
 *       to confirm the path works.
 *
 * Command names are case-insensitive.
 *
 * ============================================================================
 */

var Imported = Imported || {};
Imported.TavernABSLootBridge = true;

var TavernABSLoot = window.TavernABSLoot || {};

(function() {
  "use strict";

  var PLUGIN_NAME = "TavernABSLootBridge";
  var params = PluginManager.parameters(PLUGIN_NAME);

  var ENABLE_BRIDGE       = String(params["EnableBridge"]        || "true")  === "true";
  var DEBUG_LOGGING       = String(params["DebugLogging"]        || "false") === "true";
  var USE_INLINE_BLOCKS   = String(params["UseInlineBlocks"]     || "true")  === "true";
  var USE_NOTE_TAG        = String(params["UseEnemyNoteTag"]     || "true")  === "true";
  var NOTE_TAG_KEY        = String(params["NoteTagKey"]          || "TavernLootTable");
  var USE_DEFAULT_IF_NONE = String(params["UseDefaultIfNoTag"]   || "false") === "true";
  var DEFAULT_TABLE_NAME  = String(params["DefaultLootTableName"]|| "").trim();

  TavernABSLoot._enabled = ENABLE_BRIDGE;

  function dbg() {
    if (!DEBUG_LOGGING) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift("[TavernABSLoot]");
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

  function hasInlineTavernLootBlock(note) {
    if (!note) return false;
    // Matches <TavernLoot> or <TavernLoot: Something>
    return /<TavernLoot(?::\s*[^>]+)?>/i.test(note);
  }

  function findLootTableName(enemy) {
    if (!enemy) return null;

    // 1) meta
    if (enemy.meta && NOTE_TAG_KEY in enemy.meta) {
      var v = enemy.meta[NOTE_TAG_KEY];
      if (typeof v === "string" && v.trim().length > 0) {
        return v.trim();
      }
    }

    // 2) note regex
    if (USE_NOTE_TAG && enemy.note && typeof enemy.note === "string") {
      var re = new RegExp("<\\s*" + NOTE_TAG_KEY + "\\s*:\\s*([^>]+)>", "i");
      var m = enemy.note.match(re);
      if (m && m[1]) {
        return m[1].trim();
      }
    }

    // 3) default
    if (USE_DEFAULT_IF_NONE && DEFAULT_TABLE_NAME.length > 0) {
      return DEFAULT_TABLE_NAME;
    }

    return null;
  }

  TavernABSLoot._callRolltable = function(tableName) {
    if (!tableName || !tableName.length) return;

    if (!window.TavernCore || typeof TavernCore.exec !== "function") {
      console.error("TavernABSLootBridge: TavernCore.exec not found, cannot rolltable:", tableName);
      return;
    }

    var ctx = null;
    try {
      if ($gameMap && $gameMap._interpreter) {
        ctx = $gameMap._interpreter;
      }
    } catch (e) {
      console.error(e);
    }

    dbg("Rolling loot TABLE from ABS:", tableName);
    try {
      TavernCore.exec("loot", "rolltable", ctx, [String(tableName)]);
    } catch (e2) {
      console.error("TavernABSLootBridge: Error during loot rolltable for: " + tableName, e2);
    }
  };

  TavernABSLoot._callRolltext = function(text) {
    if (!text || !text.length) return;

    if (!window.TavernCore || typeof TavernCore.exec !== "function") {
      console.error("TavernABSLootBridge: TavernCore.exec not found, cannot rolltext.");
      return;
    }

    var ctx = null;
    try {
      if ($gameMap && $gameMap._interpreter) {
        ctx = $gameMap._interpreter;
      }
    } catch (e) {
      console.error(e);
    }

    dbg("Rolling loot TEXT from ABS enemy note.");
    try {
      TavernCore.exec("loot", "rolltext", ctx, [String(text)]);
    } catch (e2) {
      console.error("TavernABSLootBridge: Error during loot rolltext.", e2);
    }
  };

  TavernABSLoot.onEnemyDieABS = function(battler, enemyData) {
    if (!this._enabled) return;
    if (!isABSActive()) return;
    if (!battler || !enemyData) return;

    // Prevent double trigger on same enemy
    if (battler._tavernABS_LootDone) return;
    battler._tavernABS_LootDone = true;

    var note = enemyData.note || "";
    var usedInline = false;

    // 1) Inline <TavernLoot> blocks take priority if enabled
    if (USE_INLINE_BLOCKS && hasInlineTavernLootBlock(note)) {
      dbg("Enemy died in ABS with inline <TavernLoot> block. Enemy:", enemyData.name);
      usedInline = true;
      this._callRolltext(note);
    }

    // 2) If no inline used, fall back to <TavernLootTable: Name> / default
    if (!usedInline) {
      var tableName = findLootTableName(enemyData);
      if (!tableName) {
        dbg("Enemy died in ABS with no Tavern loot configuration:", enemyData.name);
        return;
      }
      dbg("Enemy died in ABS, enemy:", enemyData.name, "using table:", tableName);
      this._callRolltable(tableName);
    }
  };

  //--------------------------------------------------------------------------
  // Hook Game_Battler.prototype.die
  //--------------------------------------------------------------------------

  var _TALB_Game_Battler_die = Game_Battler.prototype.die;
  Game_Battler.prototype.die = function() {
    _TALB_Game_Battler_die.call(this);

    try {
      if (!TavernABSLoot._enabled) return;
      if (this.isEnemy && this.isEnemy()) {
        var enemyData = (typeof this.enemy === "function") ? this.enemy() : null;
        if (!enemyData) return;
        if (!isABSActive()) return;

        TavernABSLoot.onEnemyDieABS(this, enemyData);
      }
    } catch (e) {
      console.error("TavernABSLootBridge: Error in Game_Battler.die hook", e);
    }
  };

  //--------------------------------------------------------------------------
  // Plugin Commands (MV)
  //--------------------------------------------------------------------------

  var _TALB_Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _TALB_Game_Interpreter_pluginCommand.call(this, command, args);

    if (!command) return;
    var cmd = command.toLowerCase();
    if (cmd !== "tavernabsloot") return;

    var sub = (args[0] || "").toLowerCase();

    if (sub === "enable") {
      TavernABSLoot._enabled = true;
      dbg("Bridge ENABLED via plugin command.");

    } else if (sub === "disable") {
      TavernABSLoot._enabled = false;
      dbg("Bridge DISABLED via plugin command.");

    } else if (sub === "test") {
      var table = (args[1] || "").trim();
      if (!table) {
        console.error("TavernABSLootBridge: Test command requires a table name.");
        return;
      }
      dbg("TEST command: rolling table", table);
      TavernABSLoot._callRolltable(table);
    }
  };

})();