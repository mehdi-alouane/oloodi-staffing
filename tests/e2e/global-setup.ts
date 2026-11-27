import { reseed } from "./seed";

export default function globalSetup() {
  reseed();
}
