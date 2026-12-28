// Starter categories and lists. These only appear the first time you set up the app.
export const COLORS = ['orange', 'lilac', 'pink', 'lime', 'ink', 'sky', 'butter', 'white'];
export const CATS = [
  ['docs', 'Documents', 'id-card', 'ink'], ['apparel', 'Apparel', 'shirt', 'orange'],
  ['toiletries', 'Toiletries', 'bath', 'lilac'], ['electronics', 'Electronics', 'plug', 'lime'],
  ['health', 'Health', 'pill', 'pink'], ['accessories', 'Accessories', 'glasses', 'butter'],
  ['work', 'Work', 'briefcase', 'sky'], ['snacks', 'Food and snacks', 'cookie', 'white'],
];
const base = {
  docs: ['ID card', 'Wallet', 'Tickets and booking', 'House keys'],
  toiletries: ['Toothbrush', 'Toothpaste', 'Deodorant', 'Face wash'],
  electronics: ['Phone charger', 'Power bank', 'Earphones'],
  health: ['Personal medicine', 'Plasters'],
};
export const LISTS = [
  { id: 'weekend', name: 'Weekend', icon: 'backpack', color: 'orange', items: { ...base, apparel: ['T-shirts x3', 'Underwear x3', 'Socks x2', 'Trousers', 'Sleepwear', 'Light jacket'], accessories: ['Sunglasses', 'Cap'] } },
  { id: 'worktrip', name: 'Work trip', icon: 'briefcase', color: 'sky', items: { ...base, docs: ['Passport', 'ID card', 'Wallet', 'Tickets and booking', 'House keys'], work: ['Laptop', 'Laptop charger', 'Mouse', 'Name cards', 'Notebook and pen'], apparel: ['Shirts x3', 'Trousers x2', 'Underwear x4', 'Socks x4', 'Formal shoes', 'Belt', 'Sleepwear'], electronics: ['Phone charger', 'Power bank', 'Earphones', 'Travel adapter'] } },
  { id: 'beach', name: 'Beach', icon: 'sun', color: 'lime', items: { ...base, apparel: ['Swimwear x2', 'T-shirts x4', 'Shorts x3', 'Underwear x5', 'Sandals'], accessories: ['Sunglasses', 'Hat', 'Beach towel', 'Dry bag'], toiletries: ['Sunscreen', 'Toothbrush', 'Toothpaste', 'Deodorant', 'After-sun lotion'], snacks: ['Water bottle', 'Snacks'] } },
];
