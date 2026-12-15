// Русские названия основных дебютов. Редкие остаются в оригинале, варианты после двоеточия тоже.
const RU = {
  "King's Pawn Game": 'Открытое начало', "King's Pawn Opening": 'Открытое начало', "King's Knight Opening": 'Открытое начало',
  "Queen's Pawn Game": 'Дебют ферзевой пешки', 'Italian Game': 'Итальянская партия', 'Ruy Lopez': 'Испанская партия',
  'Scotch Game': 'Шотландская партия', 'Scotch Gambit': 'Шотландский гамбит', 'Philidor Defense': 'Защита Филидора',
  "Petrov's Defense": 'Русская партия', 'Russian Game': 'Русская партия', 'Vienna Game': 'Венская партия',
  'Four Knights Game': 'Дебют четырёх коней', 'Three Knights Opening': 'Дебют трёх коней', "Bishop's Opening": 'Дебют слона',
  "King's Gambit": 'Королевский гамбит', "King's Gambit Accepted": 'Принятый королевский гамбит', "King's Gambit Declined": 'Отказанный королевский гамбит',
  'Danish Gambit': 'Северный гамбит', 'Center Game': 'Центральный дебют', 'Ponziani Opening': 'Дебют Понциани',
  'Elephant Gambit': 'Гамбит слона', 'Latvian Gambit': 'Латышский гамбит', 'Sicilian Defense': 'Сицилианская защита',
  'French Defense': 'Французская защита', 'Caro-Kann Defense': 'Защита Каро-Канн', 'Scandinavian Defense': 'Скандинавская защита',
  'Alekhine Defense': 'Защита Алехина', 'Pirc Defense': 'Защита Пирца-Уфимцева', 'Modern Defense': 'Современная защита',
  'Nimzowitsch Defense': 'Защита Нимцовича', "Queen's Gambit": 'Ферзевый гамбит', "Queen's Gambit Accepted": 'Принятый ферзевый гамбит',
  "Queen's Gambit Declined": 'Отказанный ферзевый гамбит', 'Slav Defense': 'Славянская защита', 'Semi-Slav Defense': 'Полуславянская защита',
  'Tarrasch Defense': 'Защита Тарраша', 'London System': 'Лондонская система', 'Trompowsky Attack': 'Атака Тромповского',
  'Colle System': 'Система Колле', 'Catalan Opening': 'Каталонское начало', 'Indian Defense': 'Индийская защита',
  "King's Indian Defense": 'Староиндийская защита', "King's Indian Attack": 'Староиндийское начало', 'Nimzo-Indian Defense': 'Защита Нимцовича (индийская)',
  "Queen's Indian Defense": 'Новоиндийская защита', 'Grünfeld Defense': 'Защита Грюнфельда', 'Benoni Defense': 'Защита Бенони',
  'Benko Gambit': 'Волжский гамбит', 'Budapest Defense': 'Будапештский гамбит', 'Dutch Defense': 'Голландская защита',
  'Bogo-Indian Defense': 'Защита Боголюбова', 'Old Indian Defense': 'Староиндийская защита (старая система)', 'English Opening': 'Английское начало',
  'Réti Opening': 'Дебют Рети', 'Zukertort Opening': 'Дебют Цукерторта', 'Bird Opening': 'Дебют Берда',
  'Nimzo-Larsen Attack': 'Дебют Ларсена', 'Polish Opening': 'Дебют Сокольского', 'Grob Opening': 'Дебют Гроба',
  "Van't Kruijs Opening": 'Начало e3', 'Hungarian Opening': 'Начало g3', 'Rat Defense': 'Защита 1...d6', 'Blackmar-Diemer Gambit': 'Гамбит Блэкмара-Димера',
};
import { lang } from './i18n.js';
/** Название дебюта на языке интерфейса (в базе они на английском). */
export function openingRu(name) {
  if (!name || lang === 'en') return name;
  const i = name.search(/[:,]/), head = i < 0 ? name : name.slice(0, i);
  return RU[head] ? RU[head] + (i < 0 ? '' : name.slice(i)) : name;
}
