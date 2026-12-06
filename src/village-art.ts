const files = import.meta.glob<string>('./assets/village/*.png', { eager: true, query: '?url', import: 'default' });

export const villageArt = Object.fromEntries(Object.entries(files).map(([path, url]) =>
  [path.slice(path.lastIndexOf('/') + 1, -4), url]));
