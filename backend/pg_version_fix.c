/* PostgreSQL's tools stop at a server that says "18.6.0" instead of "18.6": libpq
 * reads three numbers the old way, as 180600, and pg_dump takes anything above
 * 180099 for a newer PostgreSQL. The production database says exactly that.
 * Loaded in front of libpq (LD_PRELOAD) for UEP's weekly copy (UEP-98), this
 * gives the number "18.6" would give, 180006. Every other answer is unchanged. */
#define _GNU_SOURCE
#include <dlfcn.h>

struct pg_conn;

int PQserverVersion(const struct pg_conn *conn)
{
    static int (*real)(const struct pg_conn *);
    if (!real)
        real = (int (*)(const struct pg_conn *)) dlsym(RTLD_NEXT, "PQserverVersion");
    int version = real(conn);
    if (version >= 100000 && version % 10000 >= 100)
        return version / 10000 * 10000 + version % 10000 / 100;
    return version;
}
