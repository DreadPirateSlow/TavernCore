//=============================================================================
// TavernsGuide.js
//=============================================================================
/*:
 * @plugindesc v1.0 - [GUIDE ONLY] Documentation for TavernCore & extensions (currently TavernLoot). No logic. @author Rick+LUCY
 *
 * @help
 * ============================================================================
 *  TAVERNS GUIDE
 *  Core: TavernCore.js
 *  Extensions so far: TavernLoot.js
 * ============================================================================
 *  This plugin is DOCUMENTATION ONLY.
 *  - It does not run any game logic.
 *  - Its sole purpose is to display this help text in the Plugin Manager.
 *
 *  Use this as a reference while building events & systems with TavernCore
 *  and its extensions.
 * ============================================================================
 *
 *  CONTENTS
 *  --------
 *    1. Parameter & Shorthand Reference (for formulas & param:)
 *    2. TavernCore Overview & API
 *    3. TavernLoot Extension (module: "loot")
 *       3.1  Actions: Rollevent / Rolltable
 *       3.2  Plugin parameters
 *       3.3  <TavernLoot> block syntax
 *       3.4  chance:
 *       3.5  item / weapon / armor
 *       3.6  gold:
 *       3.7  exp:
 *       3.8  param:
 *       3.9  message: / Cmessage:
 *       3.10 No-loot behavior
 *
 * ============================================================================
 * 1. PARAMETER & SHORTHAND REFERENCE
 * ============================================================================
 *
 * These are the parameters and symbols the Tavern system expects, especially
 * inside "param:" lines and gold/exp formulas.
 *
 * --------------------------------------------------------------------------
 * 1.1 Core Parameters (Game_Actor.param)
 * --------------------------------------------------------------------------
 *
 * Usable in:   param: hp +30, atk +5
 * Type:        flat integer values only (no %)
 * Effect:      permanently modifies base params of ALL party members.
 *
 * Shorthand (case-insensitive) ? Engine paramId:
 *
 *   hp, mhp   -> param(0)   // Max HP
 *   mp, mmp   -> param(1)   // Max MP
 *   atk, str  -> param(2)   // Attack
 *   def       -> param(3)   // Defense
 *   mat, int  -> param(4)   // Magic Attack
 *   mdf       -> param(5)   // Magic Defense
 *   agi       -> param(6)   // Agility
 *   luk       -> param(7)   // Luck
 *
 * Example:
 *   param: hp +30, atk +3, mdf -1
 *
 * --------------------------------------------------------------------------
 * 1.2 Extra Parameters (xparam)
 * --------------------------------------------------------------------------
 *
 * Usable in:   param: hit +10%, eva -5%
 * Type:        percent values only (±N%)
 * Effect:      permanent additive modifiers on xparams, for ALL actors.
 *
 * Shorthand ? Game_Actor.xparam(id):
 *
 *   hit -> xparam(0)   // Hit rate
 *   eva -> xparam(1)   // Evasion
 *   cri -> xparam(2)   // Critical rate
 *   cev -> xparam(3)   // Critical evasion
 *   mev -> xparam(4)   // Magic evasion
 *   mrf -> xparam(5)   // Magic reflection
 *   cnt -> xparam(6)   // Counterattack rate
 *   hrg -> xparam(7)   // HP regeneration rate
 *   mrg -> xparam(8)   // MP regeneration rate
 *   trg -> xparam(9)   // TP regeneration rate
 *
 * Example:
 *   param: hit +10%, eva -5%
 *
 *   Internally stored as:
 *   - hit += 0.10
 *   - eva -= 0.05
 *
 * --------------------------------------------------------------------------
 * 1.3 Special Parameters (sparam)
 * --------------------------------------------------------------------------
 *
 * Usable in:   param: exr +20%, pdr -10%
 * Type:        percent values only (±N%)
 * Effect:      permanent additive modifiers on sparams.
 *
 * Shorthand ? Game_Actor.sparam(id):
 *
 *   tgr -> sparam(0)   // Target rate
 *   grd -> sparam(1)   // Guard rate
 *   rec -> sparam(2)   // Recovery effect
 *   pha -> sparam(3)   // Pharmacology
 *   mcr -> sparam(4)   // MP cost rate
 *   tcr -> sparam(5)   // TP charge rate
 *   pdr -> sparam(6)   // Physical damage rate
 *   mdr -> sparam(7)   // Magic damage rate
 *   fdr -> sparam(8)   // Floor damage rate
 *   exr -> sparam(9)   // Experience rate
 *
 * Example:
 *   param: exr +20%, pdr -10%
 *
 * --------------------------------------------------------------------------
 * 1.4 Gold Formula Tokens
 * --------------------------------------------------------------------------
 *
 * Used in:   gold: lines within <TavernLoot>.
 *
 * Special symbol:
 *   Pgold  = $gameParty.gold(), the party's current gold at roll-time.
 *
 * Simple tokens (space-separated inside an expression):
 *   +N       ? flat addition (  +100 )
 *   -N       ? flat subtraction ( -50 )
 *   +N%      ? percentage of Pgold if Pgold is present first
 *   -N%      ? negative percentage of Pgold
 *
 * Range tokens:
 *   [ expr - expr ]
 *
 *   - expr uses the same grammar as above.
 *   - A random integer between low and high (inclusive) is chosen.
 *
 * Example:
 *   gold: +100, [Pgold +10% - +20%]
 *
 *   Meaning:
 *     - Always +100 gold.
 *     - Plus a random amount between 10% and 20% of current gold.
 *
 * If any expression would go negative, the final added gold is clamped
 * to not reduce party gold (design choice).
 *
 * --------------------------------------------------------------------------
 * 1.5 EXP Formula Tokens
 * --------------------------------------------------------------------------
 *
 * Used in:   exp: lines.
 *
 * Grammar: same as gold, but ignoring Pgold semantics (you typically just
 * use flat values or ranges).
 *
 * Examples:
 *   exp: +30
 *   exp: [ +10 - +50 ]
 *
 * Resulting EXP is applied to ALL party members.
 *
 * ============================================================================
 * 2. TAVERNCORE OVERVIEW
 * ============================================================================
 *
 * File: TavernCore.js
 *
 * Role:
 *   - Central command bus for all Tavern systems.
 *   - Keeps extension logic consistent and avoids plugin-command chaos.
 *
 * GLOBAL OBJECT:
 *   TavernCore
 *
 * --------------------------------------------------------------------------
 * 2.1 TavernCore.register(moduleName, apiObject)
 * --------------------------------------------------------------------------
 *
 * Registers a module and its actions.
 *
 *   moduleName : string, e.g. "loot", "contracts", "shrines"
 *   apiObject  : an object whose keys are action names and values are
 *                functions: function(interpreter, argsArray) { ... }
 *
 * Example:
 *
 *   const ContractsModule = {
 *     accept(interpreter, args)   { ... },
 *     complete(interpreter, args) { ... }
 *   };
 *
 *   TavernCore.register("contracts", ContractsModule);
 *
 * Actions are then callable via TavernCore.exec or the Tavern plugin command.
 *
 * --------------------------------------------------------------------------
 * 2.2 TavernCore.exec(moduleName, actionName, interpreter, argsArray)
 * --------------------------------------------------------------------------
 *
 * Execute a module action.
 *
 *   moduleName : string (case-insensitive) – "loot", "contracts", etc.
 *   actionName : string (case-insensitive) – "rollevent", "rolltable", etc.
 *   interpreter: usually `this` inside an event Script command
 *   argsArray  : array of arguments (optional)
 *
 * Examples:
 *
 *   ? Script:
 *       TavernCore.exec("loot", "rollevent", this);
 *
 *   ? Script:
 *       TavernCore.exec("loot", "rolltable", this, ["GoblinCache"]);
 *
 * --------------------------------------------------------------------------
 * 2.3 Generic Plugin Command (TavernCore wrapper)
 * --------------------------------------------------------------------------
 *
 * Format:
 *   Tavern <Module> <Action> [args...]
 *
 * Examples:
 *
 *   Tavern Loot RollEvent
 *   Tavern Loot RollTable GoblinCache
 *
 * Which resolve to:
 *
 *   TavernCore.exec("loot", "rollevent", interpreter, []);
 *   TavernCore.exec("loot", "rolltable", interpreter, ["GoblinCache"]);
 *
 * Script calls are the most robust and recommended, but plugin commands are
 * available as shorthand.
 *
 * ============================================================================
 * 3. TAVERNLOOT EXTENSION (module: "loot")
 * ============================================================================
 *
 * File: TavernLoot.js
 * Depends on: TavernCore.js
 *
 * Plugin load order:
 *   1) TavernCore
 *   2) TavernLoot
 *   (3+) other plugins
 *
 * Role:
 *   - Implements loot logic for events and tables.
 *   - Supports items/weapons/armors, gold, EXP, param changes, messages.
 *
 * Registered module:
 *   "loot"
 *
 * --------------------------------------------------------------------------
 * 3.1 Actions: "rollevent" and "rolltable"
 * --------------------------------------------------------------------------
 *
 *  ACTION: "rollevent"
 *  --------------------
 *  Call:
 *    ? Script:
 *      TavernCore.exec("loot", "rollevent", this);
 *
 *  Or via plugin command:
 *    Tavern Loot RollEvent
 *
 *  Behavior:
 *    - Scans the current interpreter's command list (this._list).
 *    - Finds all <TavernLoot> ... </TavernLoot> blocks.
 *    - Parses and resolves them in order.
 *    - Awards items, weapons, armors, gold, EXP, param changes.
 *    - Shows messages according to block settings and plugin parameters.
 *
 *  ACTION: "rolltable"
 *  -------------------
 *  Call:
 *    ? Script:
 *      TavernCore.exec("loot", "rolltable", this, ["TableName"]);
 *
 *  Or plugin command:
 *    Tavern Loot RollTable TableName
 *
 *  Behavior:
 *    - Looks up TableName in TavernLoot's LootTables plugin param.
 *    - Executes the table as if it were a <TavernLoot> block.
 *    - Does not require any <TavernLoot> tag in the event.
 *
 * --------------------------------------------------------------------------
 * 3.2 TavernLoot Plugin Parameters
 * --------------------------------------------------------------------------
 *
 *  DefaultMessageEnabled : boolean
 *    - If true, loot resolutions show messages by default.
 *    - Can be overridden by `message:` per block.
 *
 *  DefaultShowNoLootMessage : boolean
 *    - If true and no loot is obtained AND messages are enabled,
 *      a no-loot message is shown.
 *
 *  DefaultPlayNoLootSE : boolean
 *    - If true, plays an SE when absolutely nothing is gained.
 *    - This happens even if `message: false` in a block.
 *
 *  NoLootSE : file (audio/se)
 *    - SE to play when a roll yields no loot and DefaultPlayNoLootSE is true.
 *
 *  NoLootMessageText : string
 *    - Message to display when no loot is found and
 *      DefaultShowNoLootMessage is true.
 *
 *  LootTables : array<struct LootTable>
 *    - Reusable named loot tables.
 *    - Each entry:
 *        name : "GoblinCache"
 *        data : (note field; multi-line text)
 *          chance: 1/2
 *          item: 3,4
 *          gold: +10
 *
 *  DebugMode : boolean
 *    - If true, logs internal details to the console.
 *
 * --------------------------------------------------------------------------
 * 3.3 Event Usage: <TavernLoot> Blocks
 * --------------------------------------------------------------------------
 *
 * In an event page, add Comment(s):
 *
 *   <TavernLoot>
 *   chance: 1/2
 *   item: 5, 6
 *   gold: +100, [ +10 - +50 ]
 *   exp: [ +10 - +40 ]
 *   param: hp +30, hit +10%
 *   message: true
 *   </TavernLoot>
 *
 * Then call:
 *
 *   ? Script:
 *     TavernCore.exec("loot", "rollevent", this);
 *
 * or plugin command:
 *
 *   Tavern Loot RollEvent
 *
 * You can have multiple <TavernLoot> blocks in one event page; they are
 * all executed in the order they appear.
 *
 * --------------------------------------------------------------------------
 * 3.4 Referencing Predefined Tables
 * --------------------------------------------------------------------------
 *
 * To use a table from the LootTables plugin parameter:
 *
 *   <TavernLoot: GoblinCache>
 *   ...optional extra rules...
 *   </TavernLoot>
 *
 * This inlines the named table at the start of the block.
 *
 * Inside a block you can also use:
 *
 *   UseTable: GoblinCache
 *
 * Which inserts the table at that line position.
 *
 * --------------------------------------------------------------------------
 * 3.5 Syntax: chance:
 * --------------------------------------------------------------------------
 *
 * Sets probability for subsequent lines until the next `chance:` line.
 *
 * Formats:
 *
 *   chance: 1/3       // Fraction: NUM / DEN ? probability = NUM / DEN
 *   chance: 0.25      // Decimal probability directly
 *
 * Example:
 *
 *   chance: 1/2
 *   item: 1, 2
 *
 *   chance: 1/5
 *   weapon: 3
 *
 * If no `chance:` is ever specified, the default is 1.0 (always).
 *
 * --------------------------------------------------------------------------
 * 3.6 Syntax: item:, weapon:, armor:
 * --------------------------------------------------------------------------
 *
 * FORMAT:
 *   item: ID, IDxN, ID, ...
 *   weapon: ID, IDxN, ...
 *   armor: ID, IDxN, ...
 *
 *   - ID: database ID (1, 2, 3, ...)
 *   - xN: optional multiplier (quantity)
 *
 * Example:
 *   item: 5, 6, 8x3
 *
 *   If the current chance succeeds:
 *     - +1 of item #5
 *     - +1 of item #6
 *     - +3 of item #8
 *
 * Each entry in the list rolls against the current chance separately.
 *
 * --------------------------------------------------------------------------
 * 3.7 Syntax: gold:
 * --------------------------------------------------------------------------
 *
 * FORMAT:
 *   gold: token, token, ...
 *
 * Tokens:
 *   Simple:
 *     +100
 *     -50
 *     Pgold +10%
 *     Pgold -25%
 *
 *   Range:
 *     [ expr - expr ]
 *
 * Examples:
 *
 *   gold: +100
 *
 *   gold: [ +10 - +150 ]
 *
 *   gold: +100, [Pgold +10% - +20%]
 *
 * All tokens are evaluated and summed; final gold gain is clamped to >= 0.
 *
 * --------------------------------------------------------------------------
 * 3.8 Syntax: exp:
 * --------------------------------------------------------------------------
 *
 * FORMAT:
 *   exp: token, token, ...
 *
 * Same grammar as gold, but typically used as:
 *
 *   exp: +30
 *   exp: [ +10 - +40 ]
 *
 * Total EXP is granted to all party members.
 *
 * --------------------------------------------------------------------------
 * 3.9 Syntax: param:
 * --------------------------------------------------------------------------
 *
 * FORMAT:
 *   param: key ±N, key ±N%, ...
 *
 * Where:
 *   - key is one of the shorthand names from section 1:
 *       hp, atk, def, mat, mdf, agi, luk, hit, eva, exr, etc.
 *   - Core params: integers (±N)
 *   - xparam/sparam: percentages (±N%)
 *
 * Examples:
 *   param: hp +30, atk +3, mdf -1
 *   param: hit +10%, eva -5%
 *
 * Applied to all party members.
 *
 * --------------------------------------------------------------------------
 * 3.10 Syntax: message: and Cmessage:
 * --------------------------------------------------------------------------
 *
 *   message: true
 *   message: false
 *
 * - Overrides DefaultMessageEnabled for that block’s results.
 *
 *   Cmessage: "Custom text here"
 *
 * - Overrides standard loot result listing.
 * - Shows only this custom message instead of the auto-generated list.
 * - No-loot SE can still play if enabled and no loot is gained.
 *
 * Example:
 *
 *   message: true
 *   Cmessage: "The air feels heavier, but you find nothing else."
 *
 * --------------------------------------------------------------------------
 * 3.11 No-Loot Behavior
 * --------------------------------------------------------------------------
 *
 * A "no loot" result means:
 *   - No items
 *   - No weapons
 *   - No armors
 *   - No gold
 *   - No EXP
 *   - No param changes
 *
 * If that happens:
 *
 *   - If DefaultPlayNoLootSE is true and NoLootSE is defined:
 *       ? play that SE.
 *
 *   - If messages are enabled and DefaultShowNoLootMessage is true:
 *       ? show NoLootMessageText
 *         (unless overridden by Cmessage).
 *
 * ============================================================================
 * END OF TAVERNS GUIDE
 * ============================================================================
 */

(function() {
    // Intentionally empty. This plugin is documentation-only.
})();