import { SlackService } from '../SlackService.js';
import { ConfigKey } from '#common/types/configItem.js';
import { License } from '#common/entities/License.js';
import { Transaction } from '#common/entities/Transaction.js';

const BUGCROWD_FILTER = '^(?!.*(bugbounty|bugcrowd))';

function license(overrides: Record<string, unknown> = {}, contactDetails: Record<string, unknown> = {}): License {
    return {
        data: {
            licenseType: 'FREE',
            hosting: 'Cloud',
            appEntitlementNumber: 'E-45C-UZD-G25-Y7Y',
            addonName: 'Test App',
            lastUpdated: '2026-12-22',
            tier: '0 Users',
            maintenanceStartDate: '2026-12-22',
            contactDetails,
            ...overrides,
        },
    } as unknown as License;
}

function transaction(customerDetails: Record<string, unknown>): Transaction {
    return {
        data: {
            addonName: 'Test App',
            appEntitlementNumber: 'E-45C-UZD-G25-Y7Y',
            purchaseDetails: {
                saleDate: '2026-12-22',
                saleType: 'New',
                vendorAmount: 10,
                tier: '10 Users',
                licenseType: 'COMMERCIAL',
                hosting: 'Cloud',
                maintenanceStartDate: '2026-12-22',
                maintenanceEndDate: '2027-12-22',
            },
            customerDetails,
        },
    } as unknown as Transaction;
}

describe('SlackService - contact email fallback for missing company / site hostname', () => {
    function setup(filter?: string) {
        const values: Record<string, string | undefined> = {
            [ConfigKey.SlackChannelEvaluations]: 'evals',
            [ConfigKey.SlackEvaluationsSiteFilter]: filter,
        };
        const configDao = { get: jest.fn(async (key: string) => values[key]) } as any;
        const service = new SlackService(configDao);
        const postMessage = jest.spyOn(service, 'postMessage').mockResolvedValue();
        const map = (l: License) => service.mapLicenseForSlack({ license: l, oldLicenseData: undefined, extended: false });
        return { service, postMessage, map };
    }

    describe('mapLicenseForSlack', () => {
        const { map } = setup();

        it('uses the technical contact email for both company and hostname when both are missing', () => {
            const result = map(license({}, { technicalContact: { email: 'tech@bugcrowdninja.com' }, billingContact: { email: 'bill@acme.com' } }));
            expect(result).toMatchObject({ company: 'tech@bugcrowdninja.com (Company unknown)', cloudSiteHostname: 'tech@bugcrowdninja.com (Site unknown)' });
        });

        it('falls back to the billing contact when the technical contact has no usable email', () => {
            const result = map(license({}, { technicalContact: { email: 'RTBF' }, billingContact: { email: 'bill@acme.com' } }));
            expect(result).toMatchObject({ company: 'bill@acme.com (Company unknown)', cloudSiteHostname: 'bill@acme.com (Site unknown)' });
        });

        it('stays "Unknown" with no hostname when there is no contact email either', () => {
            const result = map(license({}, { technicalContact: { email: 'RTBF' } }));
            expect(result?.company).toBe('Unknown');
            expect(result?.cloudSiteHostname).toBeUndefined();
        });

        it('leaves real values untouched, and falls back to each independently', () => {
            const contacts = { technicalContact: { email: 'tech@acme.com' } };
            expect(map(license({ cloudSiteHostname: 'acme.atlassian.net' }, { company: 'Acme', ...contacts })))
                .toMatchObject({ company: 'Acme', cloudSiteHostname: 'acme.atlassian.net' });
            expect(map(license({ cloudSiteHostname: 'acme.atlassian.net' }, contacts)))
                .toMatchObject({ company: 'tech@acme.com (Company unknown)', cloudSiteHostname: 'acme.atlassian.net' });
            expect(map(license({}, { company: 'Acme', ...contacts })))
                .toMatchObject({ company: 'Acme', cloudSiteHostname: 'tech@acme.com (Site unknown)' });
        });

        it('treats an empty company or hostname as missing', () => {
            const result = map(license({ cloudSiteHostname: '' }, { company: '', technicalContact: { email: 'tech@acme.com' } }));
            expect(result).toMatchObject({ company: 'tech@acme.com (Company unknown)', cloudSiteHostname: 'tech@acme.com (Site unknown)' });
        });
    });

    describe('site hostname filter applied to the fallback', () => {
        it('skips anonymised licenses whose contact email matches the bugcrowd filter, and posts the rest', async () => {
            const { service, postMessage, map } = setup(BUGCROWD_FILTER);
            const bugcrowd = map(license({ appEntitlementNumber: 'E-BUG-CROWD' }, { technicalContact: { email: 'researcher@bugcrowdninja.com' } }))!;
            const other = map(license({ appEntitlementNumber: 'E-REAL-ONE' }, { technicalContact: { email: 'someone@gmail.com' } }))!;
            const noContact = map(license({ appEntitlementNumber: 'E-NO-CONTACT' }, {}))!;

            await service.postNewLicensesToSlack([bugcrowd, other, noContact]);

            const text = JSON.stringify(postMessage.mock.calls.map(c => c[2]));
            expect(text).toContain('E-REAL-ONE');
            expect(text).toContain('E-NO-CONTACT');
            expect(text).not.toContain('E-BUG-CROWD');
            expect(text).not.toContain('bugcrowdninja');
        });

        it('lets a filter target every anonymised license through the "(Site unknown)" marker', async () => {
            const { service, postMessage, map } = setup('^(?!.*\\(Site unknown\\))');
            const anonymised = map(license({ appEntitlementNumber: 'E-ANON' }, { technicalContact: { email: 'someone@gmail.com' } }))!;
            const identified = map(license({ appEntitlementNumber: 'E-IDENTIFIED', cloudSiteHostname: 'acme.atlassian.net' }, { company: 'Acme' }))!;

            await service.postNewLicensesToSlack([anonymised, identified]);

            const text = JSON.stringify(postMessage.mock.calls.map(c => c[2]));
            expect(text).toContain('E-IDENTIFIED');
            expect(text).not.toContain('E-ANON');
        });

        it('posts the bugcrowd licenses when no filter is set (showing the email as the customer)', async () => {
            const { service, postMessage, map } = setup();
            const bugcrowd = map(license({ appEntitlementNumber: 'E-BUG-CROWD' }, { technicalContact: { email: 'researcher@bugcrowdninja.com' } }))!;

            await service.postNewLicensesToSlack([bugcrowd]);

            const text = JSON.stringify(postMessage.mock.calls.map(c => c[2]));
            expect(text).toContain('*researcher@bugcrowdninja.com (Company unknown)* - Test App');
        });
    });

    describe('mapTransactionForSlack', () => {
        const { service } = setup();

        it('falls back to the contact email when the company is missing', () => {
            const result = service.mapTransactionForSlack(transaction({ technicalContact: { email: 'tech@acme.com' } }));
            expect(result.company).toBe('tech@acme.com (Company unknown)');
        });

        it('prefers the company, and ends at "Unknown" without any contact', () => {
            expect(service.mapTransactionForSlack(transaction({ company: 'Acme', technicalContact: { email: 'tech@acme.com' } })).company).toBe('Acme');
            expect(service.mapTransactionForSlack(transaction({ billingContact: { email: 'RTBF' } })).company).toBe('Unknown');
        });
    });
});
