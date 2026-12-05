import { ITEMS, type InventoryItem } from './farm';
import { itemArt } from './item-art';

export function createInventorySlot(index: number, hotbar = false) {
  const button = document.createElement('button');
  button.className = 'bag-slot';
  button.type = 'button';
  if (hotbar) button.dataset.hotbarSlot = String(index + 1);
  else button.dataset.slot = String(index + 1);

  const image = document.createElement('img');
  image.alt = '';
  image.width = image.height = 28;
  const name = document.createElement('span');
  name.className = 'slot-name';
  const quantity = document.createElement('span');
  quantity.className = 'slot-quantity';
  button.append(image, name, quantity);

  function render(item: InventoryItem | null, selected: boolean) {
    const label = item ? ITEMS[item.item].name : 'Vacío';
    const count = item && 'count' in item ? item.count : undefined;

    button.classList.toggle('empty-slot', !item);
    button.setAttribute('aria-pressed', String(selected));
    const description = label + (count === undefined ? '' : ', cantidad ' + count);
    button.setAttribute('aria-label', (hotbar ? 'Barra rápida ' : 'Espacio ') + (index + 1) + ': ' + description);
    button.title = description;
    image.hidden = !item;
    if (item) image.src = itemArt[item.item];
    name.textContent = label;
    quantity.textContent = count === undefined ? '' : String(count);
    quantity.hidden = count === undefined;
  }

  return { button, render };
}

export function createSlotList(container: HTMLElement, onSelect: (index: number) => void, hotbar = false) {
  const slots: ReturnType<typeof createInventorySlot>[] = [];
  function resize(size: number): void {
    while (slots.length > size) slots.pop()?.button.remove();
    while (slots.length < size) {
      const index = slots.length;
      const slot = createInventorySlot(index, hotbar);
      slot.button.addEventListener('click', () => onSelect(index));
      slots.push(slot);
      container.append(slot.button);
    }
  }
  return { slots, resize };
}
