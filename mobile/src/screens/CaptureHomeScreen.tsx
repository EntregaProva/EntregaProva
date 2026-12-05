import { ScrollView, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Button, colors, Footer, ui } from "../ui";

export default function CaptureHomeScreen({ onScan, onEligible }: { onScan: () => void; onEligible: () => void }) {
  return (
    <ScrollView style={ui.fill} contentContainerStyle={ui.content}>
      <View>
        <Text style={ui.eyebrow}>CAPTURA</Text>
        <Text accessibilityRole="header" style={ui.title}>Capturar comprovante</Text>
      </View>
      <View style={ui.card}>
        <View style={[ui.row, { justifyContent: "flex-start" }]}>
          <MaterialCommunityIcons name="camera-outline" size={22} color={colors.blue} aria-hidden />
          <Text style={ui.heading}>Novo canhoto</Text>
        </View>
        <Text style={ui.muted}>Fotografe um canhoto recebido durante a entrega.</Text>
        <Button label="Escanear novo canhoto" onPress={onScan} />
      </View>
      <View style={ui.card}>
        <View style={[ui.row, { justifyContent: "flex-start" }]}>
          <MaterialCommunityIcons name="truck-outline" size={22} color={colors.blue} aria-hidden />
          <Text style={[ui.heading, { flexShrink: 1 }]}>Comprovante de uma entrega</Text>
        </View>
        <Text style={ui.muted}>Selecione uma entrega atribuída a você para enviar ou reenviar o comprovante.</Text>
        <Button label="Entregas pendentes / rejeitadas" secondary onPress={onEligible} />
      </View>
      <Footer />
    </ScrollView>
  );
}
