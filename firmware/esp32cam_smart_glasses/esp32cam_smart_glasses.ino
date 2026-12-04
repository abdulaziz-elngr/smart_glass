/*
 * Smart Glasses - ESP32-CAM firmware (AI-Thinker board) - BLUETOOTH LE version
 *
 * No Wi-Fi / hotspot. The phone's browser (Chrome, Web Bluetooth) connects to the glasses
 * over Bluetooth Low Energy and asks for photos:
 *
 *   Service  SERVICE_UUID
 *     CMD  (write)  : [ 'C', id ]  -> capture one frame
 *     DATA (notify) : header [0xA5, 0x5A, id, len(uint32 LE)]  (len = 0 -> capture failed)
 *                     then the JPEG bytes in MTU-sized chunks
 *     INFO (read)   : JSON with device info
 *
 * The UUIDs below MUST match lib/esp32/client.ts in the web app.
 *
 * Arduino IDE setup:
 *   Board:            "AI Thinker ESP32-CAM"
 *   Partition scheme: "Huge APP (3MB No OTA/1MB SPIFFS)"   <- required: BLE + camera does not fit the default
 *   PSRAM:            Enabled
 *   Libraries:        none to install (BLE comes with the ESP32 Arduino core, 2.x or 3.x)
 *
 * NOTE: written for the AI-Thinker pin layout. It was not compiled in the environment
 * where it was authored, so compile and verify it on your own board first.
 */

#include "esp_camera.h"
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>   // notify descriptor (CCCD): without it Chrome says "GATT Error: Not supported"

// ============================ USER CONFIG ============================
#define DEVICE_NAME  "SmartGlass"   // what the phone shows in the Bluetooth list (also set in the app: Camera tab)

#define SERVICE_UUID "5a7c0001-9d2e-4b6f-a1c3-2f8e6d4b7a10"
#define CMD_UUID     "5a7c0002-9d2e-4b6f-a1c3-2f8e6d4b7a10"
#define DATA_UUID    "5a7c0003-9d2e-4b6f-a1c3-2f8e6d4b7a10"
#define INFO_UUID    "5a7c0004-9d2e-4b6f-a1c3-2f8e6d4b7a10"

// Bluetooth is MUCH slower than Wi-Fi (roughly 20-60 KB/s), so keep frames small.
// VGA (640x480) at quality 12 is about 15-35 KB -> ~0.5-1.5 s per photo.
// Raise to FRAMESIZE_SVGA / lower JPEG_QUALITY number for sharper text, at the cost of speed.
#define FRAME_SIZE   FRAMESIZE_VGA
#define JPEG_QUALITY 12      // 0-63, lower = better quality / bigger file
#define CAM_VFLIP    0       // set to 1 if the image is upside down on your mount
#define CAM_HMIRROR  0

// Pause between notifications. Too small -> the BLE stack drops packets; too big -> slow.
#define CHUNK_DELAY_MS 8
// =====================================================================

#define FW_VERSION "3.0.1-ble"

// AI-Thinker ESP32-CAM pins
#define PWDN_GPIO_NUM     32
#define RESET_GPIO_NUM    -1
#define XCLK_GPIO_NUM      0
#define SIOD_GPIO_NUM     26
#define SIOC_GPIO_NUM     27
#define Y9_GPIO_NUM       35
#define Y8_GPIO_NUM       34
#define Y7_GPIO_NUM       39
#define Y6_GPIO_NUM       36
#define Y5_GPIO_NUM       21
#define Y4_GPIO_NUM       19
#define Y3_GPIO_NUM       18
#define Y2_GPIO_NUM        5
#define VSYNC_GPIO_NUM    25
#define HREF_GPIO_NUM     23
#define PCLK_GPIO_NUM     22
#define FLASH_LED_GPIO     4

BLECharacteristic* dataChar = nullptr;
BLECharacteristic* infoChar = nullptr;

volatile bool    clientConnected   = false;
volatile bool    restartAdvert     = false;
volatile bool    captureRequested  = false;
volatile uint8_t requestId         = 0;
volatile uint16_t peerMtu          = 23;   // updated when the phone negotiates a bigger MTU

static const char* frameSizeLabel() {
  switch (FRAME_SIZE) {
    case FRAMESIZE_QVGA: return "320x240";
    case FRAMESIZE_VGA:  return "640x480";
    case FRAMESIZE_SVGA: return "800x600";
    case FRAMESIZE_XGA:  return "1024x768";
    case FRAMESIZE_SXGA: return "1280x1024";
    case FRAMESIZE_UXGA: return "1600x1200";
    default:             return "custom";
  }
}

// ---------------------------------------------------------------------
bool initCamera() {
  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer   = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sscb_sda = SIOD_GPIO_NUM;
  config.pin_sscb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;

  if (psramFound()) {
    config.frame_size   = FRAME_SIZE;
    config.jpeg_quality = JPEG_QUALITY;
    config.fb_count     = 2;
    config.fb_location  = CAMERA_FB_IN_PSRAM;
    config.grab_mode    = CAMERA_GRAB_LATEST;
  } else {
    config.frame_size   = FRAMESIZE_VGA;
    config.jpeg_quality = 12;
    config.fb_count     = 1;
    config.fb_location  = CAMERA_FB_IN_DRAM;
    config.grab_mode    = CAMERA_GRAB_WHEN_EMPTY;
  }

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Camera init failed: 0x%x\n", err);
    return false;
  }

  sensor_t* s = esp_camera_sensor_get();
  if (s) {
    s->set_vflip(s, CAM_VFLIP);
    s->set_hmirror(s, CAM_HMIRROR);
    s->set_whitebal(s, 1);
    s->set_awb_gain(s, 1);
  }

  // The first frames after start-up are often dark or green: discard them.
  for (int i = 0; i < 4; i++) {
    camera_fb_t* fb = esp_camera_fb_get();
    if (fb) esp_camera_fb_return(fb);
    delay(80);
  }
  return true;
}

// Returns a frame captured after the request arrived (drops a possibly stale buffered one).
static camera_fb_t* grabFresh() {
  camera_fb_t* stale = esp_camera_fb_get();
  if (stale) esp_camera_fb_return(stale);
  return esp_camera_fb_get();
}

// ---------------------------------------------------------------------
static void sendPacket(const uint8_t* data, size_t len) {
  dataChar->setValue((uint8_t*)data, len);
  dataChar->notify();
}

static void sendHeader(uint8_t id, uint32_t len) {
  uint8_t h[7] = { 0xA5, 0x5A, id,
                   (uint8_t)(len & 0xFF), (uint8_t)((len >> 8) & 0xFF),
                   (uint8_t)((len >> 16) & 0xFF), (uint8_t)((len >> 24) & 0xFF) };
  sendPacket(h, sizeof(h));
}

static void sendFrame(uint8_t id) {
  camera_fb_t* fb = grabFresh();
  if (!fb) {
    Serial.println("capture failed");
    sendHeader(id, 0);
    return;
  }

  size_t chunk = peerMtu > 23 ? (size_t)(peerMtu - 3) : 20;   // ATT payload = MTU - 3
  if (chunk > 500) chunk = 500;

  const unsigned long t0 = millis();
  sendHeader(id, (uint32_t)fb->len);
  delay(CHUNK_DELAY_MS);

  size_t sent = 0;
  while (sent < fb->len && clientConnected) {
    size_t n = fb->len - sent;
    if (n > chunk) n = chunk;
    sendPacket(fb->buf + sent, n);
    sent += n;
    delay(CHUNK_DELAY_MS);
  }

  Serial.printf("frame %u: %u bytes, chunk %u, %lu ms%s\n", id, (unsigned)fb->len, (unsigned)chunk,
                millis() - t0, sent < fb->len ? " (aborted)" : "");
  esp_camera_fb_return(fb);
}

// ---------------------------------------------------------------------
class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer*) {
    clientConnected = true;
    peerMtu = 23;
    Serial.println("Phone connected");
  }
  void onDisconnect(BLEServer*) {
    clientConnected = false;
    captureRequested = false;
    restartAdvert = true;
    Serial.println("Phone disconnected");
  }
  void onMtuChanged(BLEServer*, esp_ble_gatts_cb_param_t* param) {
    peerMtu = param->mtu.mtu;
    Serial.printf("MTU = %u\n", (unsigned)peerMtu);
  }
};

class CmdCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) {
    auto v = c->getValue();            // std::string (core 2.x) or String (core 3.x)
    if (v.length() >= 2 && (uint8_t)v[0] == 'C') {
      requestId = (uint8_t)v[1];
      captureRequested = true;
    }
  }
};

class InfoCallbacks : public BLECharacteristicCallbacks {
  void onRead(BLECharacteristic* c) {
    char json[256];
    int n = snprintf(json, sizeof(json),
      "{\"device\":\"smartglass\",\"fw\":\"%s\",\"name\":\"%s\",\"transport\":\"ble\","
      "\"framesize\":\"%s\",\"psram\":%s,\"mtu\":%u,\"uptime\":%lu,\"heap\":%u}",
      FW_VERSION, DEVICE_NAME, frameSizeLabel(), psramFound() ? "true" : "false",
      (unsigned)peerMtu, millis() / 1000UL, (unsigned)ESP.getFreeHeap());
    c->setValue((uint8_t*)json, n);
  }
};

void initBle() {
  BLEDevice::init(DEVICE_NAME);
  BLEDevice::setMTU(517);

  BLEServer* server = BLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());

  BLEService* service = server->createService(SERVICE_UUID);

  BLECharacteristic* cmd = service->createCharacteristic(
      CMD_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  cmd->setCallbacks(new CmdCallbacks());

  dataChar = service->createCharacteristic(DATA_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  dataChar->addDescriptor(new BLE2902());

  infoChar = service->createCharacteristic(INFO_UUID, BLECharacteristic::PROPERTY_READ);
  infoChar->setCallbacks(new InfoCallbacks());
  infoChar->setValue("{}");

  service->start();

  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  adv->setMinPreferred(0x06);
  adv->setMaxPreferred(0x12);
  BLEDevice::startAdvertising();
  Serial.println("Bluetooth ready, advertising as \"" DEVICE_NAME "\"");
}

// ---------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  Serial.println();
  Serial.println("Smart Glasses ESP32-CAM v" FW_VERSION);

  pinMode(FLASH_LED_GPIO, OUTPUT);
  digitalWrite(FLASH_LED_GPIO, LOW);   // keep the flash LED off

  if (!initCamera()) {
    Serial.println("Restarting in 5 seconds...");
    delay(5000);
    ESP.restart();
  }

  initBle();
}

void loop() {
  // Resume advertising after the phone leaves, so it can reconnect.
  if (restartAdvert) {
    restartAdvert = false;
    delay(300);
    BLEDevice::startAdvertising();
    Serial.println("Advertising again");
  }

  // Capture and send in loop(), NOT inside the BLE callback (that would block the BLE stack).
  if (captureRequested) {
    captureRequested = false;
    if (clientConnected) sendFrame(requestId);
  }

  delay(5);
}
