// Registers every site rule. Imported once by the gallery page.
import { artstation } from "./artstation";
import { registerRule } from "./index";
import { pinterest } from "./pinterest";

registerRule(pinterest);
registerRule(artstation);
