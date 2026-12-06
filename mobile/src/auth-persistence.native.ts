import AsyncStorage from "@react-native-async-storage/async-storage";
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import { getItemAsync, setItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY } from "expo-secure-store";
// O Firebase exporta esta função no bundle nativo, mas os tipos públicos omitem a exportação.
// @ts-expect-error Os tipos do Firebase são compartilhados com o bundle Web.
import { getReactNativePersistence } from "@firebase/auth";

const masterKey = "entregaprova.token-aes.v1";
const options = { keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const encryptedSlot = (key: string) => `entregaprova:protected:${key}`;
let encryptor: Promise<AESEncryptionKey> | undefined;

function keyForWriting() {
  encryptor ??= (async () => {
    const saved = await getItemAsync(masterKey, options);
    if (saved) return AESEncryptionKey.import(saved, "base64");
    const key = await AESEncryptionKey.generate();
    await setItemAsync(masterKey, await key.encoded("base64"), options);
    return key;
  })().catch((error: unknown) => {
    encryptor = undefined;
    throw error;
  });
  return encryptor;
}

const utf8 = (value: string) => new TextEncoder().encode(value);

async function store(key: string, value: string) {
  const encrypted = await aesEncryptAsync(utf8(value), await keyForWriting(), { additionalData: utf8(key) });
  await AsyncStorage.setItem(encryptedSlot(key), await encrypted.combined("base64"));
  await AsyncStorage.removeItem(key);
}

export const persistence = getReactNativePersistence({
  async getItem(key: string) {
    const encrypted = await AsyncStorage.getItem(encryptedSlot(key));
    if (encrypted !== null) {
      const saved = await getItemAsync(masterKey, options);
      if (!saved) {
        await AsyncStorage.multiRemove([encryptedSlot(key), key]);
        return null;
      }
      const keyMaterial = await AESEncryptionKey.import(saved, "base64");
      const bytes = await aesDecryptAsync(AESSealedData.fromCombined(encrypted), keyMaterial, { additionalData: utf8(key) });
      return new TextDecoder().decode(bytes);
    }
    const legacy = await AsyncStorage.getItem(key);
    if (legacy !== null) await store(key, legacy);
    return legacy;
  },
  setItem: store,
  removeItem: (key: string) => AsyncStorage.multiRemove([encryptedSlot(key), key]),
});
