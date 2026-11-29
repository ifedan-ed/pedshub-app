// The camera, reading a QR code: for "Approve a sign-in". expo-camera is a
// native module, so this comes with a store build (it is not in builds up to
// 1.0.1); the camera permission sentence is app.json's.
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";

import { Button } from "@/components/ui";
import { makeStyles } from "@/lib/theme";

export function QrScanner({ onCode, onCancel }: { onCode: (text: string) => void; onCancel: () => void }) {
  const st = useStyles();
  const [permission, ask] = useCameraPermissions();
  const done = useRef(false);
  useEffect(() => { if (permission && !permission.granted && permission.canAskAgain) ask(); }, [permission, ask]);

  if (!permission) return null;
  if (!permission.granted) {
    return (
      <View style={st.box}>
        <Text style={st.text}>{"PedsHub needs the camera to read the code on the computer's screen. You can type the code instead."}</Text>
        <Button label="Type the code instead" onPress={onCancel} />
      </View>
    );
  }
  return (
    <View style={st.box}>
      <CameraView
        style={st.camera}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => {
          // One read is enough; the camera keeps reporting the same code.
          if (done.current) return;
          done.current = true;
          onCode(data);
        }}
      />
      <Button label="Type the code instead" onPress={onCancel} />
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  box: { gap: 12 },
  camera: { width: "100%", aspectRatio: 1, borderRadius: 16, overflow: "hidden", backgroundColor: colors.navy },
  text: { color: colors.text, fontSize: 15, lineHeight: 21, textAlign: "center" },
}));
