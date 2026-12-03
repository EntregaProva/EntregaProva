import AsyncStorage from "@react-native-async-storage/async-storage";
// O Firebase exporta esta função no bundle nativo, mas os tipos públicos omitem a exportação.
// @ts-expect-error Os tipos do Firebase são compartilhados com o bundle Web.
import { getReactNativePersistence } from "@firebase/auth";

export const persistence = getReactNativePersistence(AsyncStorage);
