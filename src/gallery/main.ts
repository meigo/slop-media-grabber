import { mount } from "svelte";
import "./app.css";
import "../rules/all";
import App from "./App.svelte";

mount(App, { target: document.getElementById("app")! });
