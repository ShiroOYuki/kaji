# Privacy policy

Draft, not yet reviewed by a lawyer. Last updated: 2026-12-28

Kaji runs on your computer. It needs no account, has no server, and does not send your items, recipes or settings to anyone.

## What Kaji reads

- **Clipboard:** Kaji reads the clipboard text once when you press Kaji's shortcut (Ctrl+C by default), to recognise the item. The text stays in memory and is not saved. Otherwise Kaji only looks at the clipboard change counter, a number that contains no content.
- **Key state:** While running, Kaji asks Windows whether Ctrl, Alt, Shift, Esc, the left mouse button, C, and the shortcut and inventory keys you configured are held down. To tell whether C came from your keyboard or from another program, Windows also passes keyboard events to Kaji. Events for keys other than C are discarded immediately. Kaji does not record key presses.
- **Sending keys:** With Ctrl+C or Ctrl+Alt+C as the shortcut, Kaji sends no keys. With any other shortcut, only when you press it in the game does Kaji send Ctrl+Alt+C to the game once, so that the game copies the item you are pointing at.
- **Mouse position:** Used to tell whether you clicked outside the overlay, and to place the overlay next to the mouse.
- **Active window:** While the overlay is open, Kaji remembers the ID of the active window so it can return focus to it afterwards. When you press the shortcut, it also checks the class name of the active window to see whether it is the game. It does not read window titles or content, and does not save any of this.

Kaji does not read game memory, game files or your screen.

## What is stored on your computer

Everything is in `%APPDATA%\kaji`:

- Your recipes and settings, and the number of the last new version you were notified about.
- View state, such as the last item class, base, item level and recipe you selected.
- Recipes an agent sent that are waiting for your confirmation, with the name of that agent.
- Cache files created while the app runs.

Uninstalling does not delete this folder. To remove everything, quit Kaji and delete the folder.

## Network

Kaji connects only to check for updates: it asks GitHub for the latest version at startup and once a day, and when you press "Check for updates". GitHub receives your IP address and ordinary connection details, and its privacy policy applies. Kaji does not include your items, recipes or any identifier. You can turn off automatic checks under "About" in settings.

Apart from that, there is no analytics or error reporting, and new versions are never downloaded or installed automatically. When you click a recipe's source link, it opens in your browser and that site's policy applies.

## Agent connection (MCP)

An agent can connect only after you add Kaji to that agent's settings. The connection stays on your computer.

- An agent can read: the recipe guide, item classes, modifier data, and all recipes in Kaji, including notes you wrote.
- An agent can send: new recipes. By default they are saved only after you press "Add".
- An agent cannot read: your clipboard, your key presses, or the item you are looking at.

What the agent reads may be sent to its provider. See that provider's privacy policy. You can turn off the agent connection in settings at any time.

## Changes and contact

If this policy changes, this document and the date above will be updated.

- Developer: ShiroOYuki
- Contact: https://github.com/ShiroOYuki/kaji/issues
