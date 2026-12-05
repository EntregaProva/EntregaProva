const NFE_ID = /^\d{44}$/;
const STANDALONE_ID = /^avulso_[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export function isDeliveryId(value: string) {
  return NFE_ID.test(value) || STANDALONE_ID.test(value);
}
