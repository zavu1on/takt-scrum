import { labelCreationOffer } from './label-creation-offer';

const label = (name: string) => ({
  id: '8c3e4f74-8c2a-4c5d-9f83-000000000001',
  name,
  color: 'blue' as const,
});

describe('labelCreationOffer', () => {
  it('offers to create a label that the project does not have', () => {
    expect(labelCreationOffer('backend', [])).toBe('backend');
  });

  it('offers the trimmed name', () => {
    expect(labelCreationOffer('  backend  ', [])).toBe('backend');
  });

  it('offers nothing when a label has the name in any case', () => {
    expect(labelCreationOffer('backend', [label('Backend')])).toBeNull();
  });

  it('offers nothing for a string of spaces', () => {
    expect(labelCreationOffer('   ', [])).toBeNull();
  });
});
