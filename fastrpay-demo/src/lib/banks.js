// Illustrative participants only. Plain monograms, no logos, no affiliation implied.
export const BANKS = [
  { id: 'HDFC', name: 'HDFC Bank', short: 'HDFC', color: '#60a5fa' },
  { id: 'HSBC', name: 'HSBC', short: 'HSBC', color: '#f87171' },
  { id: 'CITI', name: 'Citi Bank', short: 'Citi', color: '#22d3ee' },
  { id: 'BOFA', name: 'Bank of America', short: 'BofA', color: '#c084fc' },
];

export const bankById = (id) => BANKS.find((b) => b.id === id) ?? BANKS[0];

export const START_CASH = 500000; // wCBDC (INR) each bank starts with
