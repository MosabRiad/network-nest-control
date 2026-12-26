# src/components

- Long tables draw one page (`pageOf`, `usePaged`/`Pager` in `table-tools.tsx`) and the store keeps an unchanged account's object between refreshes: drawing every row every 3 seconds was the lag.
- `DialogContent` is a fixed frame that holds the close button; only the inner `.dashboard-dialog` scrolls, so the X never leaves the window.
- Brand images (`brand.tsx`) are plain files in `public/`, never Lovable asset pointers: the VPS build must serve them itself.
- Row menus and the columns button open through `PressMenu` (`press-menu.tsx`), never a bare `DropdownMenuTrigger`: Radix's own trigger opens on the first touch, so a finger brushing the button on a phone flew the menu open.
- The loading mark everywhere in the panel is `BrandSpinner` (the logo with a ring turning around it), not a plain spinning circle.
