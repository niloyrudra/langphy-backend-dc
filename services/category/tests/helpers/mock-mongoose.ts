import { jest } from "@jest/globals";

export type MockModel = {
    find: jest.Mock;
    findOne: jest.Mock;
    countDocuments: jest.Mock;
    lean: jest.Mock;
    skip: jest.Mock;
    limit: jest.Mock;
    sort: jest.Mock;
    [key: string]: any;
};

export function mockModel(overrides: Record<string, any> = {}): MockModel {
    const find = jest.fn();
    const findOne = jest.fn();
    const countDocuments = jest.fn();
    const lean = jest.fn();
    const skip = jest.fn();
    const limit = jest.fn();
    const sort = jest.fn();

    const chain: MockModel = {
        find,
        findOne,
        countDocuments,
        lean,
        skip,
        limit,
        sort,
        ...overrides,
    };

    skip.mockReturnValue(chain);
    limit.mockReturnValue(chain);
    sort.mockReturnValue(chain);
    lean.mockReturnValue(chain);

    return chain;
}

export function mockMongoose() {
    const Schema = jest.fn().mockImplementation(function (this: any, fields: any, opts: any) {
        this.fields = fields;
        this.opts = opts;
    });
    const model = jest.fn().mockReturnValue(mockModel());

    return {
        Schema,
        model,
        Types: {
            ObjectId: {
                isValid: jest.fn(() => true),
            },
        },
        connect: (jest.fn() as any).mockResolvedValue(undefined),
        default: { Schema, model },
    };
}
