import type { Lot, Product, State } from './domain.ts';

export const legacyProduct: Product = {sku:'FIC-CATALOG-A', name:'Fictional Catalog A', price:12550};
export const legacyLot: Lot = {id:'FIC-LOT-A',sku:legacyProduct.sku,expiresOn:'2099-01-01',onHand:10000,reserved:0,quarantined:0};

export const wellnessCatalog: readonly Product[] = [
    {sku:'FIC-VIT-C-500', name:'Vitamin C 500mg', price:14900},
    {sku:'FIC-VIT-D3', name:'Vitamin D3', price:19900},
    {sku:'FIC-ZINC', name:'Zinc Supplement', price:22500},
    {sku:'FIC-MULTI', name:'Multivitamins', price:29900},
    {sku:'FIC-OMEGA3', name:'Fish Oil Omega-3', price:34900},
    {sku:'FIC-PROBIOTIC', name:'Probiotics', price:39900},
    {sku:'FIC-MAGNESIUM', name:'Magnesium', price:44900},
    {sku:'FIC-COLLAGEN', name:'Collagen Capsules', price:54900},
    {sku:'FIC-WHEY-500', name:'Whey Protein 500g', price:89900},
    {sku:'FIC-WHEY-1000', name:'Whey Protein 1kg', price:149900},
];

/** Add new stock only when introducing a SKU. Never replenish saved lots. */
export function addCatalogProducts(state: State) {
    for (const product of wellnessCatalog) {
        if (state.catalog.some(p => p.sku === product.sku)) continue;
        state.catalog.push({...product});
        state.lots.push({
            id:`${product.sku}-LOT-1`,sku:product.sku,expiresOn:'2099-01-01',
            onHand:300,reserved:0,quarantined:0,
        });
    }
    return state;
}

export function cartForSequence(sequence: number) {
    // Mix the task number before choosing lines so payment and task cycles do not fix the cart.
    let seed = sequence >>> 0;
    const pick = (size: number) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return (seed >>> 8) % size;
    };
    const options = [...wellnessCatalog];
    const count = 1 + pick(3);
    return Array.from({length:count}, () => {
        const [product] = options.splice(pick(options.length),1);
        return {sku:product.sku,quantity:1+pick(3)};
    });
}
