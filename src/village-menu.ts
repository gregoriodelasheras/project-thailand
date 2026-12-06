import { describeCost, offerIcon, offers } from './commerce';
import { calendarDate, formatDate, formatHour } from './farm-time';
import type { Farm } from './farm';
import type { Visit } from './farm-scene';
import { itemArt } from './item-art';
import { villageArt } from './village-art';
import { shopIds, shops, type ShopId } from './village';

type VillageActions = {
  buy: (shop: ShopId, id: string, count: number, token: number) => string;
  tendHen: (action: 'feed' | 'collect') => string;
};

type Screen = 'talk' | 'catalog' | 'quote' | 'receipt' | 'calendar' | 'notices' | 'village';

const serviceLabels: Record<ShopId, string> = {
  seeds: 'Comprar semillas', animals: 'Gallinas y alimento', carpenter: 'Ver construcciones',
  smith: 'Ver mejoras', restaurant: 'Ver carta', hall: 'Información del pueblo',
};

export function createVillageMenu(panel: HTMLElement, actions: VillageActions) {
  let subject: Visit | undefined;
  let farm: Farm;
  let screen: Screen = 'talk';
  let selection = '';
  let quantity = 1;
  let token = 0;
  let message = '';

  function paragraph(copy: string): HTMLElement {
    const text = document.createElement('p');
    text.textContent = copy;
    text.className = 'menu-description';
    return text;
  }

  function button(copy: string, onClick: () => void, primary = false): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = copy;
    button.className = 'menu-button' + (primary ? ' primary-button' : '');
    button.addEventListener('click', onClick);
    return button;
  }

  function go(next: Screen): void {
    screen = next;
    draw();
    panel.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }

  function photo(src: string): HTMLImageElement {
    const art = document.createElement('img');
    art.src = src;
    art.alt = '';
    return art;
  }

  function actionRow(...buttons: HTMLButtonElement[]): HTMLElement {
    const row = document.createElement('div');
    row.className = 'village-actions';
    row.append(...buttons);
    return row;
  }

  function listOffers(shop: ShopId): void {
    const products = offers(shop, farm);
    if (!products.some(offer => offer.id === selection)) {
      selection = products[0]?.id ?? '';
      quantity = 1;
    }
    const chosen = products.find(offer => offer.id === selection);
    if (!chosen) return;
    const adjustable = chosen.kind === 'goods' || chosen.kind === 'animal';
    const list = document.createElement('div');
    list.className = 'market-products';
    for (const offer of products) {
      const tile = button(offer.label + ' · ' + offer.coins, () => {
        selection = offer.id;
        quantity = 1;
        draw();
        panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
      });
      const art = offerIcon(offer);
      tile.prepend(photo(art === 'coop-icon' || art === 'chicken' ? villageArt[art] : itemArt[art]));
      tile.dataset.marketOffer = offer.id;
      tile.setAttribute('aria-pressed', String(offer.id === selection));
      list.append(tile);
    }
    panel.append(paragraph('Saldo · ' + farm.coins + ' monedas'), list, paragraph(chosen.description));
    if (adjustable) {
      const controls = document.createElement('div');
      controls.className = 'market-quantity';
      const count = document.createElement('output');
      count.textContent = String(quantity);
      count.setAttribute('aria-label', 'Cantidad');
      const adjust = (delta: number) => {
        quantity = Math.min(99, Math.max(1, quantity + delta));
        draw();
        panel.querySelector<HTMLButtonElement>(delta > 0 ? '[data-increase]' : '[data-decrease]')?.focus({ preventScroll: true });
      };
      const minus = button('−', () => adjust(-1));
      const plus = button('+', () => adjust(1));
      minus.setAttribute('aria-label', 'Reducir cantidad');
      plus.setAttribute('aria-label', 'Aumentar cantidad');
      minus.disabled = quantity <= 1;
      plus.disabled = quantity >= 99;
      minus.dataset.decrease = '';
      plus.dataset.increase = '';
      controls.append(minus, count, plus);
      panel.append(controls);
    }
    panel.append(paragraph(describeCost(chosen, quantity)),
      actionRow(button('Revisar operación', () => go('quote'), true), button('Volver al diálogo', () => go('talk'))));
  }

  function notices(): void {
    panel.append(paragraph('Horarios de los establecimientos. Abren todos los días.'));
    const hours = document.createElement('ul');
    hours.className = 'village-hours';
    shopIds.forEach(id => {
      const li = document.createElement('li');
      const shop = shops[id];
      li.textContent = shop.label + ' · ' + shop.hours.map(hour => formatHour(hour * 60)).join('–');
      hours.append(li);
    });
    panel.append(hours);
  }

  function draw(): void {
    panel.replaceChildren();
    if (!subject) return;
    if (subject.kind === 'hen') {
      const hen = farm.hens?.[subject.index];
      if (!hen) return;
      const feed = button('Alimentar', () => { message = actions.tendHen('feed'); draw(); }, true);
      const egg = button('Recoger huevo', () => { message = actions.tendHen('collect'); draw(); });
      feed.disabled = hen.fed;
      egg.disabled = !hen.egg;
      panel.append(paragraph(hen.fed ? 'Ya comió hoy.' : 'Todavía necesita una ración.'),
        paragraph(hen.egg ? 'Hay un huevo en el nido.' : 'El nido está vacío.'), actionRow(feed, egg));
      appendMessage();
      return;
    }
    if (subject.kind === 'board' || screen === 'notices') {
      notices();
      if (subject.kind === 'shop') panel.append(button('Volver al diálogo', () => go('talk')));
      return;
    }
    const shop = subject.shop;
    const info = shops[shop];
    if (screen === 'calendar') {
      const date = calendarDate(farm.day);
      const calendar = document.createElement('ol');
      calendar.className = 'village-calendar';
      for (let day = 1; day <= 28; day++) {
        const entry = document.createElement('li');
        entry.textContent = String(day);
        if (day === date.day) entry.setAttribute('aria-current', 'date');
        calendar.append(entry);
      }
      panel.append(paragraph(formatDate(farm.day)), calendar, button('Volver al diálogo', () => go('talk')));
    } else if (screen === 'village') {
      panel.append(paragraph('La granja queda al este. Las tiendas de semillas y animales son las más cercanas a la entrada.'),
        paragraph('La plaza conecta los servicios del norte con el sendero que llega a los talleres del sur.'),
        button('Volver al diálogo', () => go('talk')));
    } else if (screen === 'catalog') {
      listOffers(shop);
    } else if (screen === 'quote') {
      const chosen = offers(shop, farm).find(offer => offer.id === selection);
      if (!chosen) { go('catalog'); return; }
      const confirm = button('Confirmar operación', () => {
        if (screen !== 'quote') return;
        confirm.disabled = true;
        screen = 'receipt';
        message = actions.buy(shop, chosen.id, quantity, ++token);
        go('receipt');
      }, true);
      panel.append(paragraph(chosen.label + ' × ' + quantity), paragraph(describeCost(chosen, quantity)),
        paragraph('La operación se guarda al confirmar el resumen del amanecer.'),
        actionRow(confirm, button('Volver al catálogo', () => go('catalog'))));
    } else if (screen === 'receipt') {
      appendMessage();
      panel.append(button('Volver al catálogo', () => go('catalog')));
    } else {
      const greeting = document.createElement('div');
      greeting.className = 'village-greeting';
      greeting.append(photo(villageArt['npc-' + shop]), paragraph(info.role));
      panel.append(greeting, ...info.lines.map(paragraph));
      if (shop === 'hall') {
        panel.append(actionRow(button(serviceLabels.hall, () => go('village')), button('Calendario', () => go('calendar')),
          button('Tablón de anuncios', () => go('notices'))));
      } else {
        panel.append(button(serviceLabels[shop], () => go('catalog'), true));
      }
    }
  }

  function appendMessage(): void {
    const status = paragraph(message);
    status.setAttribute('role', 'status');
    status.id = 'village-result';
    panel.append(status);
  }

  return {
    update(visit: Visit | undefined, current: Farm): void {
      farm = current;
      if (subject !== visit) {
        screen = 'talk';
        selection = message = '';
        quantity = 1;
      }
      subject = visit;
      panel.hidden = !visit;
      if (visit) draw();
    },
  };
}
