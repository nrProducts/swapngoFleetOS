/**
 * The link that opens a UPI app with the payee and amount already filled in.
 * It only starts a payment: the money is confirmed by the company, not here.
 */
export function upiPayUrl(upiId: string, payeeName: string | null, amount: number): string {
    const params = [
        // The "@" stays as it is: some UPI apps do not decode it.
        `pa=${encodeURIComponent(upiId).replace(/%40/g, '@')}`,
        payeeName ? `pn=${encodeURIComponent(payeeName)}` : null,
        `am=${amount.toFixed(2)}`,
        'cu=INR',
    ];
    return `upi://pay?${params.filter(Boolean).join('&')}`;
}
