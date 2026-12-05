import type { Command, Direction } from './controls';
import { BAG_SLOTS, HOTBAR_SLOTS, ITEMS, isSellable, salesTotal, type Farm, type Stack } from './farm';
import { createInventorySlot } from './inventory-slot';
import type { FarmMenu } from './farm-scene';

type MenuActions = {
  toggleInventory: () => void;
  close: () => void;
  ship: (item: Stack['item'], quantity: number) => void;
  select: (index: number) => void;
  move: (from: number, to: number) => void;
  reset: () => void;
  wakeUp: () => void;
};

function coins(amount: number): string {
  return amount + ' monedas';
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
  const resetDetails = dialog.querySelector<HTMLElement>('#reset-details')!;
  const bagHelp = dialog.querySelector<HTMLElement>('#bag-help')!;
  const closeButton = dialog.querySelector<HTMLButtonElement>('#menu-close')!;
  const confirmButton = dialog.querySelector<HTMLButtonElement>('#menu-confirm')!;

  let farm: Farm | undefined;
  let menu: FarmMenu = 'world';
  let selectedSlot = 0;
  let wholeStack = false;
  let markedSlot: number | undefined;

  const slots = Array.from({ length: BAG_SLOTS }, (_, index) => {
    const slot = createInventorySlot(index);
    grid.append(slot.button);
    slot.button.addEventListener('click', () => selectSlot(index));
    return slot;
  });

  function renderSlots(current: Farm): void {
    const shipping = menu === 'shipping';
    grid.classList.toggle('sale-grid', shipping);
    grid.setAttribute('aria-label', shipping ? 'Productos vendibles' : 'Espacios de la mochila');
    slots.forEach(({ button, render }, index) => {
      const item = current.inventory[index];
      button.hidden = shipping && !isSellable(item);
      button.classList.toggle('is-marked', !shipping && index === markedSlot);
      button.classList.toggle('is-equipped', !shipping && index === current.selectedSlot);
      render(item, index === selectedSlot);
    });
  }

  function renderBag(current: Farm): void {
    renderSlots(current);
    const marked = markedSlot !== undefined;
    bagHelp.textContent = marked
      ? 'Selecciona un destino y confirma para intercambiar.'
      : 'Los cuatro primeros espacios forman la barra rápida.';
    confirmButton.textContent = marked ? 'Intercambiar' : 'Mover';
    confirmButton.disabled = !marked && !current.inventory[selectedSlot];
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
    const previousEquipped = farm?.selectedSlot;
    farm = current;
    menu = nextMenu;
    dialog.hidden = menu === 'world';
    if (dialog.hidden) return;

    if (changed) {
      selectedSlot = menu === 'inventory' ? current.selectedSlot : 0;
      wholeStack = false;
      markedSlot = undefined;
    }

    const shipping = menu === 'shipping';
    const night = menu === 'night';
    const reset = menu === 'reset';
    const inventory = menu === 'inventory';
    if (!changed && inventory && markedSlot === undefined && farm.selectedSlot !== previousEquipped) {
      selectedSlot = farm.selectedSlot;
    }
    if (shipping && !isSellable(current.inventory[selectedSlot])) {
      selectedSlot = current.inventory.findIndex(isSellable);
      wholeStack = false;
    }
    dialog.dataset.menu = menu;
    grid.hidden = night || reset;
    capacity.hidden = !inventory;
    bagHelp.hidden = !inventory;
    capacity.textContent = current.inventory.filter(Boolean).length + '/' + BAG_SLOTS;
    saleDetails.hidden = !shipping;
    nightDetails.hidden = !night;
    resetDetails.hidden = !reset;
    closeButton.hidden = night;
    unitButton.hidden = stackButton.hidden = !shipping;
    confirmButton.hidden = false;
    confirmButton.disabled = false;

    if (night) {
      renderNight(current);
    } else if (reset) {
      title.textContent = 'Reiniciar partida';
      confirmButton.textContent = 'Reiniciar';
    } else if (shipping) {
      title.textContent = 'Baúl de ventas';
      renderSlots(current);
      renderShipping(current);
    } else {
      title.textContent = 'Mochila';
      renderBag(current);
    }

    if (changed) panel.scrollTop = 0;
    if (changed || !dialog.contains(document.activeElement) ||
        (document.activeElement instanceof HTMLElement && document.activeElement.getClientRects().length === 0)) {
      dialog.focus({ preventScroll: true });
    }
  }

  function selectSlot(index: number): void {
    if (!farm || index === selectedSlot || (menu !== 'inventory' && menu !== 'shipping')) return;
    if (menu === 'shipping' && !isSellable(farm.inventory[index])) return;
    selectedSlot = index;
    wholeStack = false;
    if (menu === 'shipping') {
      renderSlots(farm);
      renderShipping(farm);
    } else {
      if (markedSlot === undefined && index < HOTBAR_SLOTS) actions.select(index);
      renderBag(farm);
    }
  }

  function setQuantity(stack: boolean): void {
    if (!farm || menu !== 'shipping' || !isSellable(farm.inventory[selectedSlot])) return;
    wholeStack = stack;
    renderShipping(farm);
  }

  function confirm(): void {
    if (menu === 'night') {
      actions.wakeUp();
    } else if (menu === 'reset') {
      actions.reset();
    } else if (menu === 'shipping') {
      const stack = farm?.inventory[selectedSlot];
      if (isSellable(stack)) actions.ship(stack.item, wholeStack ? stack.count : 1);
    } else if (menu === 'inventory' && farm) {
      if (markedSlot === undefined) {
        if (!farm.inventory[selectedSlot]) return;
        markedSlot = selectedSlot;
        renderBag(farm);
      } else {
        const source = markedSlot;
        markedSlot = undefined;
        actions.move(source, selectedSlot);
        if (selectedSlot < HOTBAR_SLOTS) actions.select(selectedSlot);
      }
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
    }
    return true;
  }

  function navigate(direction: Direction): boolean {
    if (menu === 'world') return false;
    if (menu === 'night' || menu === 'reset' || !farm) return true;

    let next = selectedSlot;
    if (menu === 'shipping') {
      const available = farm.inventory.flatMap((stack, index) => isSellable(stack) ? [index] : []);
      if (available.length === 0) return true;
      if (direction === 'left' || direction === 'right') {
        setQuantity(direction === 'right');
        return true;
      }
      const offset = direction === 'up' ? -1 : 1;
      const position = available.indexOf(selectedSlot) + offset;
      next = available[Math.max(0, Math.min(position, available.length - 1))];
    } else {
      const column = selectedSlot % HOTBAR_SLOTS;
      switch (direction) {
        case 'left': if (column > 0) next -= 1; break;
        case 'right': if (column < HOTBAR_SLOTS - 1) next += 1; break;
        case 'up': if (selectedSlot >= HOTBAR_SLOTS) next -= HOTBAR_SLOTS; break;
        case 'down': if (selectedSlot + HOTBAR_SLOTS < BAG_SLOTS) next += HOTBAR_SLOTS; break;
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
