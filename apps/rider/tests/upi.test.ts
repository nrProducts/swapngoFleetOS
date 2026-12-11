import { describe, expect, it } from 'vitest';
import { upiPayUrl } from '../src/lib/upi';

describe('upiPayUrl', () => {
    it('fills in the payee and the amount', () => {
        expect(upiPayUrl('fleet@okbank', 'City Rides', 1500))
            .toBe('upi://pay?pa=fleet@okbank&pn=City%20Rides&am=1500.00&cu=INR');
    });

    it('leaves the name out when there is none, and cannot be broken out of', () => {
        expect(upiPayUrl('a&am=1@bank', null, 99.5))
            .toBe('upi://pay?pa=a%26am%3D1@bank&am=99.50&cu=INR');
    });
});
