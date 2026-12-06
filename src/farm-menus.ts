import type { Command, Direction } from './controls';
import { calendarDate } from './farm-time';
import { ITEMS, MAX_ENERGY, isFood, isSellable, itemCount, salesTotal, type Farm, type Stack } from './farm';
import { createSlotList } from './inventory-slot';
import { createVillageMenu } from './village-menu';
import { shops, type ShopId } from './village';
import type { FarmMenu, Visit } from './farm-scene';

const BAG_COLUMNS = 4;

type MenuActions = {
  toggleInventory: () => void;
  close: () => void;
  changeTab: (menu: 'inventory' | 'stats') => void;
  ship: (item: Stack['item'], quantity: number) => void;
  select: (index: number) => void;
  move: (from: number, to: number) => void;
  requestExit: () => void;
  exit: () => void;
  sleep: () => void;
  wakeUp: () => void;
  eat: (index: number) => void;
  buy: (shop: ShopId, id: string, count: number, token: number) => string;
  tendHen: (action: 'feed' | 'collect') => string;
};

function coins(amount: number): string {
  return amount + ' monedas';
}

export function createFarmMenus(dialog: HTMLDivElement, actions: MenuActions) {
  const title = dialog.querySelector<HTMLElement>('#menu-title')!;
  const panel = dialog.querySelector<HTMLDivElement>('.dialog-panel')!;
  const capacity = dialog.querySelector<HTMLElement>('#bag-capacity')!;
  const startTabs = dialog.querySelector<HTMLElement>('#start-tabs')!;
  const bagTab = dialog.querySelector<HTMLButtonElement>('#bag-tab')!;
  const statsTab = dialog.querySelector<HTMLButtonElement>('#stats-tab')!;
  const playerStats = dialog.querySelector<HTMLDListElement>('#player-stats')!;
  const forcedSleep = dialog.querySelector<HTMLElement>('#forced-sleep')!;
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
  const exitDetails = dialog.querySelector<HTMLElement>('#exit-details')!;
  const bagHelp = dialog.querySelector<HTMLElement>('#bag-help')!;
  const exitButton = dialog.querySelector<HTMLButtonElement>('#menu-exit')!;
  const closeButton = dialog.querySelector<HTMLButtonElement>('#menu-close')!;
  const foodButton = dialog.querySelector<HTMLButtonElement>('#menu-eat')!;
  const village = createVillageMenu(dialog.querySelector<HTMLElement>('#village-menu')!, actions);
  const confirmButton = dialog.querySelector<HTMLButtonElement>('#menu-confirm')!;

  let farm: Farm | undefined;
  let menu: FarmMenu = 'world';
  let selectedSlot = 0;
  let wholeStack = false;
  let markedSlot: number | undefined;

  const { slots, resize: resizeSlots } = createSlotList(grid, selectSlot);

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
      : 'La barra rápida muestra toda la mochila.';
    confirmButton.textContent = marked ? 'Intercambiar' : 'Mover';
    confirmButton.disabled = !marked && !current.inventory[selectedSlot];
    foodButton.hidden = marked || !isFood(current.inventory[selectedSlot]);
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

  function renderStats(current: Farm): void {
    const date = calendarDate(current.day);
    const entries = [
      ['Monedas', current.coins],
      ['Energía', current.energy + '/' + MAX_ENERGY],
      ['Madera', itemCount(current, 'wood')],
      ['Piedra', itemCount(current, 'stone')],
      ['Estación', date.season],
      ['Día de la estación', date.day],
      ['Año', date.year],
    ];
    if (current.playerName?.trim()) entries.unshift(['Nombre', current.playerName.trim()]);
    const rows = entries.map(([label, value]) => {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = String(label);
      description.textContent = String(value);
      row.append(term, description);
      return row;
    });
    playerStats.replaceChildren(...rows);
  }

  function renderNight(current: Farm): void {
    title.textContent = 'Ventas del día ' + calendarDate(current.day).day;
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

  function update(current: Farm, nextMenu: FarmMenu, wasForced: boolean, visit?: Visit): void {
    const changed = menu !== nextMenu;
    const previousEquipped = farm?.selectedSlot;
    farm = current;
    menu = nextMenu;
    village.update(menu === 'visit' ? visit : undefined, current);
    dialog.hidden = menu === 'world';
    if (dialog.hidden) return;
    resizeSlots(current.inventory.length);

    if (changed) {
      selectedSlot = menu === 'inventory' ? current.selectedSlot : 0;
      wholeStack = false;
      markedSlot = undefined;
    }

    const shipping = menu === 'shipping';
    const night = menu === 'night';
    const exit = menu === 'exit';
    const sleep = menu === 'sleep';
    const inventory = menu === 'inventory';
    const stats = menu === 'stats';
    if (!changed && inventory && markedSlot === undefined && farm.selectedSlot !== previousEquipped) {
      selectedSlot = farm.selectedSlot;
    }
    if (shipping && !isSellable(current.inventory[selectedSlot])) {
      selectedSlot = current.inventory.findIndex(isSellable);
      wholeStack = false;
    }
    dialog.dataset.menu = menu;
    grid.hidden = night || exit || stats || sleep || menu === 'visit';
    startTabs.hidden = !inventory && !stats;
    bagTab.setAttribute('aria-pressed', String(inventory));
    statsTab.setAttribute('aria-pressed', String(stats));
    playerStats.hidden = !stats;
    forcedSleep.hidden = !night || !wasForced;
    capacity.hidden = !inventory;
    bagHelp.hidden = !inventory;
    capacity.textContent = current.inventory.filter(Boolean).length + '/' + current.inventory.length;
    saleDetails.hidden = !shipping;
    nightDetails.hidden = !night;
    exitDetails.hidden = !exit;
    closeButton.hidden = night;
    closeButton.textContent = sleep ? 'Seguir jugando' : exit ? 'Cancelar' : 'Cerrar';
    exitButton.hidden = !inventory && !stats;
    unitButton.hidden = stackButton.hidden = !shipping;
    confirmButton.hidden = stats || menu === 'visit';
    foodButton.hidden = true;
    confirmButton.disabled = false;

    if (menu === 'visit') {
      title.textContent = visit?.kind === 'shop' ? shops[visit.shop].npc :
        visit?.kind === 'hen' ? 'Gallina ' + (visit.index + 1) : 'Tablón de anuncios';
    } else if (night) {
      renderNight(current);
    } else if (sleep) {
      title.textContent = '¿Dormir?';
      confirmButton.textContent = 'Dormir';
    } else if (exit) {
      title.textContent = '¿Salir al título?';
      confirmButton.textContent = 'Salir al título';
    } else if (shipping) {
      title.textContent = 'Baúl de ventas';
      renderSlots(current);
      renderShipping(current);
    } else if (stats) {
      title.textContent = 'Estadísticas';
      renderStats(current);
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
      if (markedSlot === undefined) actions.select(index);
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
    } else if (menu === 'sleep') {
      actions.sleep();
    } else if (menu === 'exit') {
      actions.exit();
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
        actions.select(selectedSlot);
      }
    }
  }

  function command(button: Command): boolean {
    const startMenu = menu === 'inventory' || menu === 'stats';
    if (button === 'start' && (menu === 'world' || startMenu)) {
      actions.toggleInventory();
      return true;
    }
    if (menu === 'world') return false;

    switch (button) {
      case 'a': confirm(); break;
      case 'x': if (startMenu) actions.changeTab(menu === 'stats' ? 'inventory' : 'stats'); break;
      case 'b': actions.close(); break;
    }
    return true;
  }

  function navigate(direction: Direction): boolean {
    if (menu === 'world') return false;
    if (menu === 'visit' || menu === 'night' || menu === 'exit' || menu === 'stats' || menu === 'sleep' || !farm) return true;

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
      const column = selectedSlot % BAG_COLUMNS;
      switch (direction) {
        case 'left': if (column > 0) next -= 1; break;
        case 'right': if (column < BAG_COLUMNS - 1 && selectedSlot + 1 < farm.inventory.length) next += 1; break;
        case 'up': if (selectedSlot >= BAG_COLUMNS) next -= BAG_COLUMNS; break;
        case 'down': if (selectedSlot + BAG_COLUMNS < farm.inventory.length) next += BAG_COLUMNS; break;
      }
    }

    selectSlot(next);
    slots[next].button.focus({ preventScroll: true });
    slots[next].button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }

  bagTab.addEventListener('click', () => actions.changeTab('inventory'));
  statsTab.addEventListener('click', () => actions.changeTab('stats'));
  unitButton.addEventListener('click', () => setQuantity(false));
  stackButton.addEventListener('click', () => setQuantity(true));
  foodButton.addEventListener('click', () => actions.eat(selectedSlot));
  exitButton.addEventListener('click', actions.requestExit);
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
