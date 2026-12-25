//go:build !windows

package main

import "os/exec"

func hiddenWindow(cmd *exec.Cmd) {}
