const casesData = {
  "standardMode1Match": [
    {
      "equation": "8+3-4=0",
      "expectedSolutions": 2,
      "description": "三数运算（+、-）"
    },
    {
      "equation": "6-5=17",
      "expectedSolutions": 1,
      "description": "减法"
    },
    {
      "equation": "5+7=2",
      "expectedSolutions": 2,
      "description": "加法"
    },
    {
      "equation": "6+4=4",
      "expectedSolutions": 2,
      "description": "加法"
    },
    {
      "equation": "9/3=2",
      "expectedSolutions": 2,
      "description": "除法"
    },
    {
      "equation": "3*3=6",
      "expectedSolutions": 3,
      "description": "乘法"
    }
  ],
  "handwrittenMode1Match": [
    {
      "equation": "(0)H+(6)H=(9)H",
      "expectedSolutions": 3,
      "description": "手写数字运算"
    },
    {
      "equation": "2+(4)H=5",
      "expectedSolutions": 1,
      "description": "混合标准与手写"
    },
    {
      "equation": "(1)H+2=5",
      "expectedSolutions": 2,
      "description": "手写1加法"
    },
    {
      "equation": "(4)H+5=(9)H",
      "expectedSolutions": 1,
      "description": "手写4运算"
    },
    {
      "equation": "2*3=(9)H",
      "expectedSolutions": 2,
      "description": "乘法结果手写9"
    },
    {
      "equation": "6/3=3",
      "expectedSolutions": 2,
      "description": "除法"
    },
    {
      "equation": "(9)H+3-2=5",
      "expectedSolutions": 1,
      "description": "三数运算"
    }
  ],
  "standardMode2Match": [
    {
      "equation": "1+3=5",
      "expectedSolutions": 5,
      "maxMutations": 10000
    },
    {
      "equation": "5+2=8",
      "expectedSolutions": 3,
      "maxMutations": 10000
    },
    {
      "equation": "3-2=0",
      "expectedSolutions": 5,
      "maxMutations": 10000
    },
    {
      "equation": "6-4=3",
      "expectedSolutions": 2,
      "maxMutations": 10000
    },
    {
      "equation": "8-6=1",
      "expectedSolutions": 6,
      "maxMutations": 10000
    },
    {
      "equation": "5+5=8",
      "expectedSolutions": 7,
      "maxMutations": 10000
    },
    {
      "equation": "111+1=0",
      "expectedSolutions": 4,
      "maxMutations": 10000
    },
    {
      "equation": "64+98=11",
      "expectedSolutions": 2,
      "maxMutations": 10000
    },
    {
      "equation": "41+29=78",
      "expectedSolutions": 6,
      "maxMutations": 40000
    },
    {
      "equation": "79-39=17",
      "expectedSolutions": 8,
      "maxMutations": 40000
    },
    {
      "equation": "94-35=48",
      "expectedSolutions": 9,
      "maxMutations": 20000
    },
    {
      "equation": "1+7=8+8",
      "expectedSolutions": 16,
      "maxMutations": 10000
    }
  ],
  "handwrittenMode2Match": [
    {
      "equation": "(1)H(1)H(1)H+(1)H=(0)H",
      "expectedSolutions": 7,
      "maxMutations": 30000
    },
    {
      "equation": "2+3=8",
      "expectedSolutions": 9,
      "maxMutations": 10000
    },
    {
      "equation": "(1)H+2=5",
      "expectedSolutions": 2,
      "maxMutations": 20000
    },
    {
      "equation": "(9)H+2=8",
      "expectedSolutions": 4,
      "maxMutations": 10000
    },
    {
      "equation": "5+(7)H=8",
      "expectedSolutions": 2,
      "maxMutations": 10000
    },
    {
      "equation": "2*3=5",
      "expectedSolutions": 2,
      "maxMutations": 10000
    },
    {
      "equation": "2*3=(6)H",
      "expectedSolutions": 3,
      "maxMutations": 10000
    }
  ]
};

export default casesData;
