// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// The Electron process talks to this helper over pipes. Only the Vapor child
// gets a controlling terminal. Keep resize messages off the input stream so
// every byte, including Ctrl-C and bracketed paste, reaches the terminal driver.
#define _DEFAULT_SOURCE
#define _DARWIN_C_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#ifdef __APPLE__
#include <util.h>
#else
#include <pty.h>
#endif

enum { control = 3 };
static volatile sig_atomic_t stopping;
static void stop(int sig) { stopping = sig; }

struct buffer {
    unsigned char bytes[16384];
    size_t size, offset;
};

static int again(void) {
    return errno == EAGAIN || errno == EWOULDBLOCK || errno == EINTR;
}

static int fill(int fd, struct buffer *b) {
    ssize_t n = read(fd, b->bytes, sizeof b->bytes);
    if (n <= 0) return n < 0 && again();
    b->size = (size_t)n;
    b->offset = 0;
    return 1;
}

static int flush(int fd, struct buffer *b) {
    ssize_t n = write(fd, b->bytes + b->offset, b->size);
    if (n <= 0) return n < 0 && again();
    b->offset += (size_t)n;
    b->size -= (size_t)n;
    return 1;
}

static int resize_terminal(int master, unsigned char frame[4], size_t *used) {
    ssize_t n = read(control, frame + *used, 4 - *used);
    if (n <= 0) return n < 0 && again();
    *used += (size_t)n;
    if (*used == 4) {
        struct winsize size = {
            .ws_col = frame[0] | frame[1] << 8,
            .ws_row = frame[2] | frame[3] << 8,
        };
        *used = 0;
        if (size.ws_col && size.ws_row) ioctl(master, TIOCSWINSZ, &size);
    }
    return 1;
}

// Keep a single block in each direction. The control pipe stays responsive
// even while the agent floods stdout or ignores a paste.
static void relay(int master) {
    struct buffer in = {0}, out = {0};
    unsigned char frame[4];
    size_t used = 0;
    if (fcntl(master, F_SETFL, O_NONBLOCK) < 0 || fcntl(1, F_SETFL, O_NONBLOCK) < 0) return;
    while (!stopping) {
        struct pollfd fds[] = {
            {control, POLLIN, 0},
            {in.size ? -1 : STDIN_FILENO, POLLIN, 0},
            {out.size ? STDOUT_FILENO : -1, POLLOUT, 0},
            {out.size && !in.size ? -1 : master, (out.size ? 0 : POLLIN) | (in.size ? POLLOUT : 0), 0},
        };
        if (poll(fds, 4, -1) < 0) {
            if (errno == EINTR) continue;
            break;
        }
        if (fds[0].revents && !resize_terminal(master, frame, &used)) break;
        if (fds[1].revents && !fill(STDIN_FILENO, &in)) break;
        if (fds[2].revents && !flush(STDOUT_FILENO, &out)) break;
        // Polling a hung-up master while the last output block waits for a
        // reader would spin. Discard pending input and finish that block.
        if (fds[3].revents & (POLLHUP | POLLERR)) in.size = 0;
        if (!out.size && (fds[3].revents & (POLLIN | POLLHUP | POLLERR))) {
            if (!fill(master, &out)) break;
        }
        if (in.size && (fds[3].revents & POLLOUT) && !flush(master, &in)) break;
    }
}

int main(int argc, char **argv) {
    if (argc < 2 || argv[1][0] != '/' || fcntl(control, F_GETFD) < 0) return 126;
    struct winsize size = {.ws_row = 24, .ws_col = 80};
    struct sigaction action = {.sa_handler = stop};
    sigemptyset(&action.sa_mask);
    sigaction(SIGTERM, &action, NULL);
    int master, status;
    pid_t pid = forkpty(&master, NULL, NULL, &size);
    if (pid < 0) return 126;
    if (!pid) {
        close(control);
        execv(argv[1], argv + 1);
        _exit(127);
    }
    signal(SIGPIPE, SIG_IGN);
    relay(master);
    close(master);
    // Closing the terminal hangs up the foreground group. Reap before
    // returning. Signal only while the child PID is reserved for this job.
    for (int i = 0; i < 30; ++i) {
        pid_t result = waitpid(pid, &status, WNOHANG);
        if (result == pid) return WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status);
        if (result < 0 && errno != EINTR) return 1;
        nanosleep(&(struct timespec){.tv_nsec = 10000000}, NULL);
    }
    kill(-pid, SIGKILL);
    kill(pid, SIGKILL);
    while (waitpid(pid, &status, 0) < 0 && errno == EINTR) {}
    return 137;
}
