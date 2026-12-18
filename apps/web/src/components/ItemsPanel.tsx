import { ItemList } from "./ItemList";

/** The plan: two cards, centred in the pane, with room on the left. */
export function ItemsPanel() {
  return (
    <div className="h-full min-h-0 overflow-auto flex flex-col pl-10 pr-4 py-4">
      <div className="my-auto pointer-events-auto"><ItemList /></div>
    </div>
  );
}
