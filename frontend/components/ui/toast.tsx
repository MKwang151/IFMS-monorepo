"use client";

import React from "react";
import { cssTransition, ToastContainer } from "react-toastify";

const toastTransition = cssTransition({
  enter: "ifms-toast-enter",
  exit: "ifms-toast-exit",
  collapse: false,
});

export function ToastStack() {
  return (
    <ToastContainer
      position="top-center"
      theme="dark"
      transition={toastTransition}
      autoClose={4000}
      hideProgressBar={false}
      newestOnTop
      closeOnClick
      pauseOnFocusLoss
      draggable
      pauseOnHover
    />
  );
}
