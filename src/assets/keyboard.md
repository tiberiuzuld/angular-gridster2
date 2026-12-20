### Keyboard

Press Tab to reach an item, then use the keys below. An item takes the focus when the keyboard can move, resize or
select it: with `draggable.keyboard`, `resizable.keyboard` or `selectable.enabled`.

| Key                          | What it does                                                                                                              | Option                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Tab, Shift + Tab             | moves the focus to the next or the previous item                                                                          |                                            |
| Space or Enter               | grabs the focused item, and drops it when it is grabbed; selects it                                                       | `draggable.keyboard`, `selectable.enabled` |
| Arrow keys                   | move the grabbed item by a cell, or the right and bottom edges of an item being resized                                   | `draggable.keyboard`, `resizable.keyboard` |
| Shift + Space or Enter       | starts resizing the focused item; Space or Enter then keeps the size. Without keyboard resize: selects the items up to it | `resizable.keyboard`, `selectable.enabled` |
| Escape                       | puts a grabbed or resized item back; otherwise selects none                                                               |                                            |
| Ctrl or Cmd + Space or Enter | adds the focused item to the selection, or takes it out                                                                   | `selectable.enabled`                       |
| Ctrl or Cmd + A              | selects all items                                                                                                         | `selectable.multiple`                      |

An item that loses the focus while it is grabbed is dropped. A screen reader reads what happens to the item;
`keyboardAnnouncement` gives the text in place of the English one, and this page shows it next to the options. The options are described on the Drag, Resize, Selection and Misc pages.
