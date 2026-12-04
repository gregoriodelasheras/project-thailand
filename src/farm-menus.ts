import type { Command, Direction } from './controls';
import { BAG_SLOTS, ITEMS, salesTotal, type Farm, type ItemId, type Stack } from './farm';
import type { FarmMenu } from './farm-scene';
import seedsUrl from './assets/turnip-seed.png';
import turnipUrl from './assets/turnip.png';

const BAG_COLUMNS = 4;
const ICONS: Record<ItemId, string> = { 'turnip-seed': seedsUrl, turnip: turnipUrl };

type MenuActions = {
  toggleInventory: () => void;
  close: () => void;
  ship: (item: ItemId, quantity: number) => void;
  wakeUp: () => void;
};

function coins(amount: number): string {
  return amount + ' monedas';
}

function isSellable(stack: Stack | null | undefined): stack is Stack {
  return stack != null && ITEMS[stack.item].price > 0;
}

export function createFarmMenus(dialog: HTMLDivElement, actions: MenuActions) {
  const title = dialog.querySelector<HTMLElement>('#menu-title')!;
  const panel = dialog.querySelector<HTMLDivElement>('.dialog-panel')!;
  const capacity = dialog.querySelector<HTMLElement>('#bag-capacity')!;
  const grid = dialog.querySelector<HTMLDivElement>('#slot-grid')!;
  const saleDetails = dialog.querySelector<HTMLDivElement>('#sale-details')!;
  const saleSelection = dialog.querySelector<HTMLElement>('#sale-selection')!;
  const salePending = dialog.querySelector<HTMLElement>('#sale-pending')!;
  const unitButton = dialog.querySelector<HTMLButtonElement>('#sell-unit')!;
  const stackButton = dialog.querySelector<HTMLButtonElement>('#sell-stack')!;
  const nightDetails = dialog.querySelector<HTMLDivElement>('#night-details')!;
  const nightEmpty = dialog.querySelector<HTMLElement>('#night-empty')!;
  const nightSales = dialog.querySelector<HTMLTableElement>('#night-sales')!;
  const nightTotal = dialog.querySelector<HTMLElement>('#night-total')!;
  const closeButton = dialog.querySelector<HTMLButtonElement>('#menu-close')!;
  const confirmButton = dialog.querySelector<HTMLButtonElement>('#menu-confirm')!;

  let farm: Farm | undefined;
  let menu: FarmMenu = 'world';
  let selectedSlot = 0;
  let wholeStack = false;

  const slots = Array.from({ length: BAG_SLOTS }, (_, index) => {
    const button = document.createElement('button');
    button.className = 'bag-slot';
    button.type = 'button';
    button.dataset.slot = String(index + 1);

    const image = document.createElement('img');
    image.alt = '';
    image.width = image.height = 28;
    const name = document.createElement('span');
    name.className = 'slot-name';
    const quantity = document.createElement('span');
    quantity.className = 'slot-quantity';
    button.append(image, name, quantity);
    grid.append(button);

    button.addEventListener('click', () => {
      selectSlot(index);
    });

    return { button, image, name, quantity };
  });

  function renderSlots(current: Farm): void {
    const shipping = menu === 'shipping';
    grid.classList.toggle('sale-grid', shipping);
    grid.setAttribute('aria-label', shipping ? 'Productos vendibles' : 'Espacios de la mochila');
    slots.forEach(({ button, image, name, quantity }, index) => {
      const stack = current.inventory[index];
      button.hidden = shipping && !isSellable(stack);
      button.classList.toggle('empty-slot', stack === null);
      button.setAttribute('aria-pressed', String(index === selectedSlot));
      image.hidden = !stack;
      if (stack) image.src = ICONS[stack.item];
      name.textContent = stack ? ITEMS[stack.item].name : 'Vacío';
      quantity.textContent = stack ? String(stack.count) : '';
      quantity.hidden = !stack;
      button.setAttribute('aria-label', stack
        ? ITEMS[stack.item].name + ', cantidad ' + stack.count
        : 'Espacio ' + (index + 1) + ', vacío');
    });
  }

  function renderShipping(current: Farm): void {
    const stack = current.inventory[selectedSlot];
    const pending = salesTotal(current);
    salePending.textContent = 'Por cobrar hoy · ' + coins(pending);

    const available = isSellable(stack);
    grid.hidden = !available;
    unitButton.disabled = stackButton.disabled = confirmButton.disabled = !available;
    unitButton.setAttribute('aria-pressed', String(available && !wholeStack));
    stackButton.setAttribute('aria-pressed', String(available && wholeStack));

    if (!available) {
      saleSelection.textContent = 'La mochila está sin productos vendibles.';
      confirmButton.hidden = true;
      return;
    }

    const unitPrice = ITEMS[stack.item].price;
    const quantity = wholeStack ? stack.count : 1;
    saleSelection.textContent = coins(unitPrice) + ' por unidad';
    confirmButton.textContent = 'Depositar ' + quantity + ' · ' + coins(quantity * unitPrice);
  }

  function renderNight(current: Farm): void {
    title.textContent = 'Ventas del día ' + current.day;
    nightEmpty.hidden = current.deposits.length > 0;
    nightSales.hidden = current.deposits.length === 0;
    const rows = current.deposits.map(({ item, count }) => {
      const row = document.createElement('tr');
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = ITEMS[item].name;
      const quantity = document.createElement('td');
      quantity.textContent = String(count);
      const subtotal = document.createElement('td');
      subtotal.textContent = coins(ITEMS[item].price * count);
      row.append(name, quantity, subtotal);
      return row;
    });
    nightSales.tBodies[0].replaceChildren(...rows);
    nightTotal.textContent = coins(salesTotal(current));
    confirmButton.textContent = 'Continuar';
  }

  function update(current: Farm, nextMenu: FarmMenu): void {
    const changed = menu !== nextMenu;
    farm = current;
    menu = nextMenu;
    dialog.hidden = menu === 'world';
    if (dialog.hidden) return;

    if (changed) {
      selectedSlot = 0;
      wholeStack = false;
    }

    const shipping = menu === 'shipping';
    const night = menu === 'night';
    if (shipping && !isSellable(current.inventory[selectedSlot])) {
      selectedSlot = current.inventory.findIndex(isSellable);
      wholeStack = false;
    }
    dialog.dataset.menu = menu;
    grid.hidden = night;
    capacity.hidden = menu !== 'inventory';
    capacity.textContent = current.inventory.filter(Boolean).length + '/' + BAG_SLOTS;
    saleDetails.hidden = !shipping;
    nightDetails.hidden = !night;
    closeButton.hidden = night;
    unitButton.hidden = stackButton.hidden = !shipping;
    confirmButton.hidden = !shipping && !night;
    confirmButton.disabled = false;

    if (night) {
      renderNight(current);
    } else {
      title.textContent = shipping ? 'Baúl de ventas' : 'Mochila';
      renderSlots(current);
      if (shipping) renderShipping(current);
    }

    if (changed) panel.scrollTop = 0;
    if (changed || !dialog.contains(document.activeElement) ||
        (document.activeElement instanceof HTMLElement && document.activeElement.getClientRects().length === 0)) {
      dialog.focus({ preventScroll: true });
    }
  }

  function selectSlot(index: number): void {
    if (!farm || index === selectedSlot || menu === 'world' || menu === 'night') return;
    if (menu === 'shipping' && !isSellable(farm.inventory[index])) return;
    selectedSlot = index;
    wholeStack = false;
    renderSlots(farm);
    if (menu === 'shipping') renderShipping(farm);
  }

  function setQuantity(stack: boolean): void {
    if (!farm || menu !== 'shipping' || !isSellable(farm.inventory[selectedSlot])) return;
    wholeStack = stack;
    renderShipping(farm);
  }

  function confirm(): void {
    if (menu === 'night') {
      actions.wakeUp();
    } else if (menu === 'shipping') {
      const stack = farm?.inventory[selectedSlot];
      if (isSellable(stack)) actions.ship(stack.item, wholeStack ? stack.count : 1);
    }
  }

  function command(button: Command): boolean {
    if (button === 'start' && (menu === 'world' || menu === 'inventory')) {
      actions.toggleInventory();
      return true;
    }
    if (menu === 'world') return false;

    switch (button) {
      case 'a': confirm(); break;
      case 'b': actions.close(); break;
      case 'x': setQuantity(false); break;
      case 'y': setQuantity(true); break;
    }
    return true;
  }

  function navigate(direction: Direction): boolean {
    if (menu === 'world') return false;
    if (menu === 'night' || !farm) return true;

    let next = selectedSlot;
    if (menu === 'shipping') {
      const available = farm.inventory.flatMap((stack, index) => isSellable(stack) ? [index] : []);
      if (available.length === 0) return true;
      const offset = direction === 'up' || direction === 'left' ? -1 : 1;
      const position = available.indexOf(selectedSlot) + offset;
      next = available[Math.max(0, Math.min(position, available.length - 1))];
    } else {
      const column = selectedSlot % BAG_COLUMNS;
      switch (direction) {
        case 'left': if (column > 0) next -= 1; break;
        case 'right': if (column < BAG_COLUMNS - 1) next += 1; break;
        case 'up': if (selectedSlot >= BAG_COLUMNS) next -= BAG_COLUMNS; break;
        case 'down': if (selectedSlot + BAG_COLUMNS < BAG_SLOTS) next += BAG_COLUMNS; break;
      }
    }

    selectSlot(next);
    slots[next].button.focus();
    return true;
  }

  unitButton.addEventListener('click', () => setQuantity(false));
  stackButton.addEventListener('click', () => setQuantity(true));
  closeButton.addEventListener('click', actions.close);
  confirmButton.addEventListener('click', confirm);

  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
      .filter((button) => button.getClientRects().length > 0);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.shiftKey
      ? (index <= 0 ? buttons.length - 1 : index - 1)
      : (index + 1) % buttons.length;
    event.preventDefault();
    buttons[next]?.focus();
  });

  return { update, command, navigate };
}
