#pragma once

// A small test harness: TEST registers a case, CHECK and NEAR record failures without stopping it.

#include <cmath>
#include <functional>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace test
{
struct Case
{
    std::string name;
    std::function<void()> run;
};

inline std::vector<Case>& cases()
{
    static std::vector<Case> all;
    return all;
}

inline int& failures()
{
    static int n = 0;
    return n;
}

struct Register
{
    Register (const char* name, std::function<void()> fn) { cases().push_back ({ name, std::move (fn) }); }
};

inline void fail (const char* file, int line, const std::string& what)
{
    ++failures();
    std::cerr << "  FAIL " << file << ":" << line << "  " << what << "\n";
}
} // namespace test

#define TEST_CAT2(a, b) a##b
#define TEST_CAT(a, b) TEST_CAT2 (a, b)
#define TEST(name) \
    static void TEST_CAT (test_fn_, __LINE__)(); \
    static test::Register TEST_CAT (test_reg_, __LINE__) (name, TEST_CAT (test_fn_, __LINE__)); \
    static void TEST_CAT (test_fn_, __LINE__)()

#define CHECK(cond) \
    do { if (! (cond)) test::fail (__FILE__, __LINE__, #cond); } while (false)

#define NEAR(actual, expected, tolerance) \
    do { \
        const double a_ = (actual), e_ = (expected), t_ = (tolerance); \
        if (! (std::abs (a_ - e_) <= t_)) \
        { \
            std::ostringstream s_; \
            s_ << #actual << " = " << a_ << ", expected " << e_ << " +/- " << t_; \
            test::fail (__FILE__, __LINE__, s_.str()); \
        } \
    } while (false)
