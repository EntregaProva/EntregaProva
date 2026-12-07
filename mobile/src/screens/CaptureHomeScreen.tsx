import { ScrollView, Text, View } from "react-native";
import { Button, useUi } from "../ui";

export default function CaptureHomeScreen({ onScan, onEligible }: { onScan: () => void; onEligible: () => void }) {
  const { ui } = useUi();
  return (
    <ScrollView style={ui.fill} contentContainerStyle={ui.content}>
      <Text accessibilityRole="header" style={ui.title}>Capturar comprovante</Text>
      <View style={ui.card}>
        <Text style={ui.heading}>Novo canhoto</Text>
        <Text style={ui.muted}>Fotografe um canhoto recebido durante a entrega.</Text>
        <Button label="Escanear novo canhoto" onPress={onScan} />
      </View>
      <View style={ui.card}>
        <Text style={ui.heading}>Comprovante de uma entrega</Text>
        <Text style={ui.muted}>Selecione uma entrega atribuída a você para enviar ou reenviar o comprovante.</Text>
        <Button label="Entregas pendentes / rejeitadas" secondary onPress={onEligible} />
      </View>
    </ScrollView>
  );
}
