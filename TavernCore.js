/*:
 * @plugindesc v1.0 - TavernCore: central command bus for Tavern systems (Loot, etc). @author Rick+LUCY
 *
 * @help
 * ============================================================================
 * TavernCore.js
 * ============================================================================
 * Provides a central, stable API for Tavern-related systems.
 *
 * GLOBAL API:
 *
 *   TavernCore.register(moduleName, apiObject)
 *     - moduleName: string, e.g. "loot"
 *     - apiObject: { actionName(interpreter, argsArray) { ... }, ... }
 *
 *   TavernCore.exec(moduleName, actionName, interpreter, argsArray)
 *     - moduleName: string (case-insensitive)
 *     - actionName: string (case-insensitive)
 *     - interpreter: usually `this` inside events
 *     - argsArray: optional array of additional arguments
 *
 * RECOMMENDED EVENT USAGE (SCRIPT COMMANDS):
 *
 *   ? Script:
 *      TavernCore.exec("loot", "rollevent", this);
 *
 *   ? Script:
 *      TavernCore.exec("loot", "rolltable", this, ["GoblinCache"]);
 *
 * PLUGIN COMMAND (optional):
 *
 *   Plugin Command:
 *      Tavern Loot RollEvent
 *
 *   Plugin Command:
 *      Tavern Loot RollTable GoblinCache
 *
 * Core itself does NOT implement loot. That lives in TavernLoot.js.
 * ============================================================================
 */

var TavernCore = TavernCore || {};

(function() {
    "use strict";

    // -------------------------------------------------------------------------
    // Internal registry
    // -------------------------------------------------------------------------
    TavernCore._modules = TavernCore._modules || {};

    /**
     * Register a module and its actions.
     * moduleName: string, e.g. "loot"
     * api: object mapping actionName -> function(interpreter, argsArray)
     */
    TavernCore.register = function(moduleName, api) {
        if (!moduleName || !api) return;
        var key = String(moduleName).toLowerCase();
        this._modules[key] = api;
    };

    /**
     * Execute a registered action.
     * moduleName: string (case-insensitive)
     * actionName: string (case-insensitive)
     * interpreter: current Game_Interpreter (or null)
     * argsArray: array of strings or values
     */
    TavernCore.exec = function(moduleName, actionName, interpreter, argsArray) {
        moduleName = (moduleName || "").toLowerCase();
        actionName = (actionName || "").toLowerCase();
        var mod = this._modules[moduleName];
        if (!mod) {
            console.warn("TavernCore: module not found:", moduleName);
            return;
        }

        var fn = null;
        // Prefer exact key match
        if (mod.hasOwnProperty(actionName) && typeof mod[actionName] === "function") {
            fn = mod[actionName];
        } else {
            // Fallback: try camelCase variant if actionName has no case
            var keys = Object.keys(mod);
            for (var i = 0; i < keys.length; i++) {
                if (keys[i].toLowerCase() === actionName) {
                    fn = mod[keys[i]];
                    break;
                }
            }
        }

        if (!fn) {
            console.warn("TavernCore: action not found:", moduleName + "." + actionName);
            return;
        }

        try {
            return fn.call(mod, interpreter || null, Array.isArray(argsArray) ? argsArray : []);
        } catch (e) {
            console.error("TavernCore.exec error in", moduleName + "." + actionName, e);
        }
    };

    // -------------------------------------------------------------------------
    // Generic plugin command: "Tavern <Module> <Action> [args...]"
    // -------------------------------------------------------------------------
    var _TavernCore_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        _TavernCore_pluginCommand.call(this, command, args);
        if (!command) return;

        var cmd = command.toLowerCase();
        if (cmd !== "tavern") return;

        var moduleName = (args[0] || "").toLowerCase();
        var actionName = (args[1] || "").toLowerCase();
        var rest = args.slice(2);

        if (!moduleName || !actionName) return;

        TavernCore.exec(moduleName, actionName, this, rest);
    };

})();